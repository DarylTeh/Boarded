import {
  ExtractedFlightSchema,
  type AirportDirectory,
  type ExtractedFlight,
  type FlightHistoryService,
  type FlightLeg,
  type HistorySnapshot,
  type LegDraft,
  type PersistenceRepository,
} from '../shared/contracts';
import { stableId } from '../shared/utils/ids';
import { buildLegs, isUserTouched } from './build-legs';
import {
  compareLegs,
  compareText,
  hasUnknownAirport,
  missingFieldsOf,
  normalizeDraft,
  sortKeyOf,
} from './normalize';
import { groupTrips } from './trips';
import { matchesSource } from './user-legs';

export interface FlightHistoryOptions {
  repository: PersistenceRepository;
  airports: AirportDirectory;
  /** Clock for deletion timestamps. */
  now?: () => Date;
}

type Ingesting = FlightHistoryService & {
  ingest(flights: ExtractedFlight[]): Promise<HistorySnapshot>;
};

/**
 * The repository cannot delete legs, so a leg that no longer exists (two records turned out to be
 * one flight) is retired: soft-deleted with no sources. Retired legs are never shown.
 */
const retire = (leg: FlightLeg, at: string): FlightLeg => ({
  ...leg,
  sourceMessageIds: [],
  ambiguousWithLegIds: [],
  deletedAt: leg.deletedAt ?? at,
});

/** The user's own entry: their values, normalized, with review flags recomputed. */
function userFields(draft: LegDraft, airports: AirportDirectory) {
  const core = normalizeDraft(draft, airports);
  const missingFields = missingFieldsOf(core);
  return {
    ...core,
    missingFields,
    needsReview: missingFields.length > 0 || hasUnknownAirport(core, airports),
    sortKey: sortKeyOf(core),
    userEdited: true,
    ambiguousWithLegIds: [],
  };
}

function manualLeg(draft: LegDraft, airports: AirportDirectory, existing: FlightLeg[]): FlightLeg {
  const fields = userFields(draft, airports);
  const key = JSON.stringify(normalizeDraft(draft, airports));
  const taken = new Set(existing.map((l) => l.id));
  let copy = 0;
  while (taken.has(stableId('man', key, String(copy)))) copy++;
  const id = stableId('man', key, String(copy));
  return {
    id,
    tripId: id,
    ...fields,
    status: 'confirmed',
    sourceMessageIds: [],
    bookingReferences: [],
    statusHistory: [],
    replacesLegId: null,
    replacedByLegId: null,
    reviewedMessageIds: [],
    userStatus: null,
    deletedAt: null,
  };
}

const reviewedNow = (leg: FlightLeg): FlightLeg => ({
  ...leg,
  reviewedMessageIds: [...new Set([...leg.reviewedMessageIds, ...leg.sourceMessageIds])].sort(),
});

export function createFlightHistoryService(options: FlightHistoryOptions): Ingesting {
  const { repository, airports, now = () => new Date() } = options;
  const allLegs = () => repository.listLegs({ includeDeleted: true });

  /** Recomputes and stores legs and trips; `changed` carries a pending user action. */
  async function rebuild(changed?: FlightLeg): Promise<HistorySnapshot> {
    const stored = await allLegs();
    const existing = changed ? [...stored.filter((l) => l.id !== changed.id), changed] : stored;
    const extractions = await repository.listExtractions();
    const built = groupTrips(buildLegs(extractions, existing, airports), airports);
    const ids = new Set(built.legs.map((l) => l.id));
    const at = now().toISOString();
    const retired = existing
      .filter((l) => !ids.has(l.id) && !isUserTouched(l) && l.deletedAt === null)
      .map((l) => retire(l, at));
    await repository.saveLegs([...built.legs, ...retired]);
    await repository.replaceTrips(built.trips);
    return { legs: built.legs.filter((l) => l.deletedAt === null), trips: built.trips };
  }

  // Writes are serialized so concurrent syncs and edits cannot interleave.
  let queue: Promise<unknown> = Promise.resolve();
  function serialize<T>(work: () => Promise<T>): Promise<T> {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  }

  const change = (legId: string, update: (leg: FlightLeg) => FlightLeg | Promise<FlightLeg>) =>
    serialize(async () => {
      const leg = (await allLegs()).find((l) => l.id === legId);
      if (!leg) throw new Error('Flight not found');
      return rebuild(await update(leg));
    });

  /**
   * An edit that lands back on what the mail says is no longer an edit, so mail applies again.
   * Undoing an edit may restore a value that newer mail has since changed, so for an edited leg
   * whatever any earlier stage of its mail said counts too.
   */
  async function edited(leg: FlightLeg, draft: LegDraft): Promise<FlightLeg> {
    const next = { ...leg, ...userFields(draft, airports) };
    if (!next.sourceMessageIds.length) return next;
    const all = await repository.listExtractions();
    const matches = (extractions: ExtractedFlight[]) =>
      matchesSource(next, buildLegs(extractions, [], airports));
    const sources = new Set(next.sourceMessageIds);
    const own = all
      .filter((f) => sources.has(f.sourceMessageId))
      .sort((a, b) => compareText(a.sourceReceivedAt, b.sourceReceivedAt));
    const undone = leg.userEdited && own.some((_, i) => matches(own.slice(0, i + 1)));
    return undone || matches(all) ? { ...next, userEdited: false } : next;
  }

  return {
    ingest: (flights) =>
      serialize(async () => {
        await repository.saveExtractions(flights.map((f) => ExtractedFlightSchema.parse(f)));
        return rebuild();
      }),
    snapshot: () =>
      serialize(async () => {
        const legs = (await repository.listLegs()).sort(compareLegs);
        const trips = (await repository.listTrips()).sort(
          (a, b) =>
            compareText(a.startDate ?? '9999', b.startDate ?? '9999') || compareText(a.id, b.id),
        );
        return { legs, trips };
      }),
    addLeg: (draft) => serialize(async () => rebuild(manualLeg(draft, airports, await allLegs()))),
    updateLeg: (legId, draft) => change(legId, (leg) => edited(leg, draft)),
    deleteLeg: (legId) => change(legId, (leg) => ({ ...leg, deletedAt: now().toISOString() })),
    restoreLeg: (legId) => change(legId, (leg) => ({ ...leg, deletedAt: null })),
    markReviewed: (legId) => change(legId, reviewedNow),
    setStatus: (legId, status) =>
      change(legId, (leg) => ({
        ...reviewedNow(leg),
        userStatus: status,
        // A leg from mail gets its status back on rebuild; a manual entry has only this one.
        status: status ?? (leg.sourceMessageIds.length ? leg.status : 'confirmed'),
      })),
  };
}

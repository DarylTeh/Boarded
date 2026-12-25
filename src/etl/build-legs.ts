import type { AirportDirectory, ExtractedFlight, FlightLeg } from '../shared/contracts';
import { stableId } from '../shared/utils/ids';
import { clusterFlights, doubtOf, isForward } from './dedupe';
import { flagAmbiguities, linkReplacements, type Draft } from './links';
import { hasUnknownAirport, missingFieldsOf, normalizeExtraction, sortKeyOf } from './normalize';
import { applyNotices } from './notices';
import { indexBy } from './index-by';
import { openQuestions, resolveCluster, unique } from './resolve';
import { matchUserLegs, mergeUserLeg } from './user-legs';

/** Identity from the facts first announced, so later delays do not change the id. */
function legId(draft: Draft, taken: Set<string>): string {
  const { records } = draft.cluster;
  const first = <T>(read: (f: ExtractedFlight) => T | null | undefined) =>
    records.map(read).find((v) => v !== null && v !== undefined) ?? null;
  const parts = [
    draft.flightNumber,
    first((f) => f.departureTime?.localDate),
    draft.departureAirport,
    draft.arrivalAirport,
    draft.flightNumber ? null : (draft.bookingReferences[0] ?? null),
  ];
  let id = stableId('leg', ...parts);
  if (taken.has(id)) id = stableId('leg', ...parts, records[0]?.extractionId ?? null);
  taken.add(id);
  return id;
}

function toLeg(draft: Draft, id: string, airports: AirportDirectory): FlightLeg {
  const missingFields = missingFieldsOf(draft);
  const core = {
    flightNumber: draft.flightNumber,
    departureAirport: draft.departureAirport,
    departureTime: draft.departureTime,
    arrivalAirport: draft.arrivalAirport,
    arrivalTime: draft.arrivalTime,
  };
  return {
    id,
    tripId: id,
    ...core,
    status: draft.status,
    needsReview:
      missingFields.length > 0 ||
      draft.conflicting ||
      draft.ambiguousWith.size > 0 ||
      draft.doubts.size > 0 ||
      hasUnknownAirport(core, airports),
    missingFields,
    sortKey: sortKeyOf(core),
    sourceMessageIds: draft.sourceMessageIds,
    bookingReferences: draft.bookingReferences,
    statusHistory: draft.statusHistory,
    replacesLegId: null,
    replacedByLegId: null,
    ambiguousWithLegIds: [],
    userEdited: false,
    reviewedMessageIds: [],
    userStatus: null,
    deletedAt: null,
  };
}

/**
 * A status other than confirmed, and any later change of status, comes from reading an email, and
 * that reading can be wrong. These are the emails that have to be seen before it is trusted.
 */
const statusMessages = (draft: Draft): string[] =>
  draft.statusHistory.flatMap((change, i) =>
    (i > 0 || change.status !== 'confirmed') && change.sourceMessageId
      ? [change.sourceMessageId]
      : [],
  );

/** A status read from mail is never silent: its emails stay doubts until the user has seen them. */
function flagStatusChanges(drafts: Draft[]): void {
  for (const draft of drafts) for (const m of statusMessages(draft)) draft.doubts.add(m);
}

/**
 * Reviewing settles emails, not outcomes. When the status the mail gives has changed since the
 * leg was stored (an older email turned up and made a doubted notice count), the emails behind
 * the status are open again, and the leg is flagged whatever the user settled before.
 */
function reopen(leg: FlightLeg, stored: FlightLeg | undefined, draft: Draft) {
  const reviewed = stored?.reviewedMessageIds;
  const again = new Set(statusMessages(draft));
  const flipped = !!stored && !stored.userStatus && stored.status !== leg.status && again.size > 0;
  if (!flipped) return { leg, reviewed };
  return {
    leg: { ...leg, needsReview: true },
    reviewed: reviewed?.filter((m) => !again.has(m)),
  };
}

/**
 * A reviewed leg stays quiet until an email the user has not seen joins it. Missing fields and
 * unknown airports are facts about the record, so reviewing cannot dismiss them.
 */
function applyReview(
  leg: FlightLeg,
  reviewed: string[] | undefined,
  airports: AirportDirectory,
  draft: Draft,
): FlightLeg {
  if (!reviewed?.length) return leg;
  const seen = leg.sourceMessageIds.every((m) => reviewed.includes(m));
  const incomplete = leg.missingFields.length > 0 || hasUnknownAirport(leg, airports);
  // A new email re-opens the leg only for what is new: old doubts stay settled.
  const fresh =
    draft.conflicting ||
    draft.ambiguousWith.size > 0 ||
    [...draft.doubts].some((m) => !reviewed.includes(m));
  return {
    ...leg,
    reviewedMessageIds: reviewed,
    needsReview: incomplete || (!seen && (leg.userEdited ? leg.needsReview : fresh)),
    ambiguousWithLegIds: seen ? [] : leg.ambiguousWithLegIds,
  };
}

/** A status set by hand wins over the mail until the user clears it. */
const applyUserStatus = (leg: FlightLeg, status: FlightLeg['userStatus'] | undefined): FlightLeg =>
  status ? { ...leg, status, userStatus: status } : leg;

/** A message that cannot say which flight it means puts every flight of the booking in doubt. */
function flagBookings(drafts: Draft[]): void {
  const byBooking = indexBy(drafts, (d) => d.bookingReferences);
  for (const draft of drafts) {
    for (const message of openQuestions(draft.cluster.records)) {
      const affected = new Set([draft, ...draft.bookingReferences.flatMap(byBooking)]);
      for (const leg of affected) {
        leg.doubts.add(message);
        leg.sourceMessageIds = unique([...leg.sourceMessageIds, message]);
      }
    }
  }
}

/**
 * Rebuilds every leg from all stored extractions, then re-applies what the user changed. The
 * result depends only on the set of extractions and the user's edits, never on ingest order.
 */
export function buildLegs(
  extractions: ExtractedFlight[],
  existing: FlightLeg[],
  airports: AirportDirectory,
): FlightLeg[] {
  const normalized = extractions.map((f) => normalizeExtraction(f, airports));
  const clustered: Draft[] = clusterFlights(normalized).map((cluster) => {
    const resolved = resolveCluster({ records: cluster.records });
    // A forward has no reliable date, so a status it carries that lost out is worth a look.
    const overruled = (f: ExtractedFlight) =>
      isForward(f) && f.status !== 'confirmed' && f.status !== resolved.status;
    const doubtful = cluster.records.filter((f) => doubtOf(f) || overruled(f));
    return {
      ...resolved,
      cluster,
      replaces: null,
      replacedBy: null,
      ambiguousWith: new Set<Draft>(),
      doubts: new Set(doubtful.map((f) => f.sourceMessageId)),
    };
  });
  flagBookings(clustered);
  const drafts = linkReplacements(applyNotices(clustered));
  flagAmbiguities(drafts);
  flagStatusChanges(drafts);

  const taken = new Set<string>();
  const computed = drafts.map((d) => toLeg(d, legId(d, taken), airports));
  const matches = matchUserLegs(computed, existing);
  const ids = computed.map((leg, i) => matches.get(i)?.id ?? leg.id);
  const idByDraft = new Map(drafts.map((d, i) => [d, ids[i] ?? '']));
  const idOf = (draft: Draft) => idByDraft.get(draft) ?? '';
  const stored = new Map(existing.map((l) => [l.id, l]));
  const legs = drafts.map((draft, i) => {
    const linked: FlightLeg = {
      ...toLeg(draft, idOf(draft), airports),
      replacesLegId: draft.replaces ? idOf(draft.replaces) : null,
      replacedByLegId: draft.replacedBy ? idOf(draft.replacedBy) : null,
      ambiguousWithLegIds: [...draft.ambiguousWith].map(idOf).sort(),
    };
    const user = matches.get(i);
    const merged = user ? mergeUserLeg(user, linked, draft.doubts) : linked;
    const before = stored.get(merged.id);
    const { leg, reviewed } = reopen(merged, before, draft);
    const checked = applyReview(leg, reviewed, airports, draft);
    return applyUserStatus(checked, before?.userStatus);
  });
  const matched = new Set([...matches.values()].map((l) => l.id));
  const current = new Set(ids);
  // User legs with no matching email (manual entries) are carried over unchanged.
  const kept = existing.filter((l) => isUserTouched(l) && !matched.has(l.id) && !current.has(l.id));
  return [...legs, ...kept];
}

export const isUserTouched = (leg: FlightLeg) =>
  leg.userEdited ||
  leg.userStatus !== null ||
  (leg.deletedAt !== null && leg.sourceMessageIds.length > 0);

import type { ExtractedFlight } from '../shared/contracts';
import type { Cluster } from './dedupe';
import { indexBy } from './index-by';
import { unique, type Resolved } from './resolve';

type Replaced = NonNullable<ExtractedFlight['replaces']>;

export interface Draft extends Resolved {
  cluster: Cluster;
  replaces: Draft | null;
  replacedBy: Draft | null;
  ambiguousWith: Set<Draft>;
  /** Messages that hinted at a status change for this flight without plainly saying so. */
  doubts: Set<string>;
}

export function addStatus(leg: Resolved, f: ExtractedFlight, status: Resolved['status']): void {
  leg.sourceMessageIds = unique([...leg.sourceMessageIds, f.sourceMessageId]);
  const last = leg.statusHistory.at(-1);
  if (last && last.at > f.sourceReceivedAt) return;
  leg.status = status;
  if (last?.status !== status) {
    leg.statusHistory = [
      ...leg.statusHistory,
      { status, sourceMessageId: f.sourceMessageId, at: f.sourceReceivedAt },
    ];
  }
}

/** A replaced flight that no other email described is still recorded, as a partial leg. */
function replacedStub(f: ExtractedFlight, replaces: Replaced): Draft {
  const date = replaces.departureDate;
  return {
    flightNumber: replaces.flightNumber,
    departureAirport: null,
    departureTime: date
      ? {
          originalText: date,
          localDate: date,
          localTime: null,
          timeZoneText: null,
          timeZone: null,
          utc: null,
          confidence: 'medium',
        }
      : null,
    arrivalAirport: null,
    arrivalTime: null,
    status: 'superseded',
    sourceMessageIds: [f.sourceMessageId],
    bookingReferences: f.bookingReference ? [f.bookingReference] : [],
    statusHistory: [
      { status: 'superseded', sourceMessageId: f.sourceMessageId, at: f.sourceReceivedAt },
    ],
    conflicting: false,
    cluster: { records: [f] },
    replaces: null,
    replacedBy: null,
    ambiguousWith: new Set(),
    doubts: new Set(),
  };
}

/**
 * The flight a replacement refers to. Without a date, the number alone could mean any day, so the
 * booking must agree or there must be only one such flight.
 */
function replacedBy(
  candidates: Draft[],
  by: Draft,
  f: ExtractedFlight,
  replaces: Replaced,
): Draft | undefined {
  const { flightNumber, departureDate } = replaces;
  const others = candidates.filter(
    (c) => c !== by && (!departureDate || c.departureTime?.localDate === departureDate),
  );
  const booked = others.filter((c) => c.bookingReferences.includes(f.bookingReference ?? ''));
  if (flightNumber) {
    if (departureDate) return others[0];
    if (booked.length) return booked[0];
    const unbooked = !f.bookingReference || !others[0]?.bookingReferences.length;
    return others.length === 1 && unbooked ? others[0] : undefined;
  }
  return booked.find(
    (c) => c.departureAirport === by.departureAirport && c.arrivalAirport === by.arrivalAirport,
  );
}

/** Marks replaced flights superseded and links them to their replacement. */
export function linkReplacements(drafts: Draft[]): Draft[] {
  const stubs: Draft[] = [];
  const byNumber = indexBy(drafts, (d) => [d.flightNumber]);
  const byBooking = indexBy(drafts, (d) => d.bookingReferences);
  for (const draft of drafts) {
    for (const f of draft.cluster.records) {
      const { replaces } = f;
      if (!replaces || draft.replaces) continue;
      const { flightNumber } = replaces;
      const candidates = flightNumber ? byNumber(flightNumber) : byBooking(f.bookingReference);
      let old = replacedBy(candidates, draft, f, replaces);
      // A dateless mention of the same number is the flight itself being rescheduled.
      const known = flightNumber && (replaces.departureDate || flightNumber !== draft.flightNumber);
      if (!old && known) {
        old = replacedStub(f, replaces);
        stubs.push(old);
      }
      if (!old || old.replacedBy) continue;
      addStatus(old, f, 'superseded');
      old.replacedBy = draft;
      draft.replaces = old;
    }
  }
  return [...drafts, ...stubs];
}

const agree = (a: string | null | undefined, b: string | null | undefined) => !!a && a === b;

/** Two records that might be one flight but cannot safely be merged. */
function looksAlike(a: Draft, b: Draft): boolean {
  if (a.replacedBy || b.replacedBy || a.status === 'cancelled' || b.status === 'cancelled') {
    return false;
  }
  if (!agree(a.departureTime?.localDate, b.departureTime?.localDate)) return false;
  const sameRoute =
    agree(a.departureAirport, b.departureAirport) && agree(a.arrivalAirport, b.arrivalAirport);
  // Same flight and day with another route.
  if (agree(a.flightNumber, b.flightNumber)) return !sameRoute;
  if (!sameRoute) return false;
  // Codeshare or typo (same time), or a record lacking the number that fits more than one flight.
  if (agree(a.departureTime?.localTime, b.departureTime?.localTime)) return true;
  return !a.flightNumber || !b.flightNumber;
}

export function flagAmbiguities(drafts: Draft[]): void {
  // Only drafts sharing a day and either a flight number or a route can look alike.
  const keys = (d: Draft) => {
    const date = d.departureTime?.localDate;
    if (!date) return [];
    const route =
      d.departureAirport && d.arrivalAirport
        ? `${date}|${d.departureAirport}|${d.arrivalAirport}`
        : null;
    return [route, d.flightNumber ? `${date}|${d.flightNumber}` : null];
  };
  const near = indexBy(drafts, keys);
  for (const a of drafts) {
    for (const b of keys(a).flatMap(near)) {
      if (a === b || !looksAlike(a, b)) continue;
      a.ambiguousWith.add(b);
      b.ambiguousWith.add(a);
    }
  }
}

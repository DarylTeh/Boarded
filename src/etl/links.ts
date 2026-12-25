import type { ExtractedFlight } from '../shared/contracts';
import { isBookingNotice, type Cluster } from './dedupe';
import { unique, type Resolved } from './resolve';

type Replaced = NonNullable<ExtractedFlight['replaces']>;

export interface Draft extends Resolved {
  cluster: Cluster;
  replaces: Draft | null;
  replacedBy: Draft | null;
  ambiguousWith: Set<Draft>;
}

function addStatus(leg: Resolved, f: ExtractedFlight, status: Resolved['status']): void {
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
  };
}

function isReplaced(candidate: Draft, by: Draft, f: ExtractedFlight, replaces: Replaced): boolean {
  const { flightNumber, departureDate } = replaces;
  if (candidate === by) return false;
  if (departureDate && candidate.departureTime?.localDate !== departureDate) return false;
  if (flightNumber) return candidate.flightNumber === flightNumber;
  return (
    !!f.bookingReference &&
    candidate.bookingReferences.includes(f.bookingReference) &&
    candidate.departureAirport === by.departureAirport &&
    candidate.arrivalAirport === by.arrivalAirport
  );
}

/** Marks replaced flights superseded and links them to their replacement. */
export function linkReplacements(drafts: Draft[]): Draft[] {
  const all = [...drafts];
  for (const draft of drafts) {
    for (const f of draft.cluster.records) {
      const { replaces } = f;
      if (!replaces) continue;
      let old = all.find((c) => isReplaced(c, draft, f, replaces));
      if (!old && replaces.flightNumber && replaces.departureDate) {
        old = replacedStub(f, replaces);
        all.push(old);
      }
      if (!old || old.replacedBy || draft.replaces) continue;
      addStatus(old, f, 'superseded');
      old.replacedBy = draft;
      draft.replaces = old;
    }
  }
  return all;
}

/** Applies a notice that names only a booking to every flight under that booking. */
export function applyBookingNotices(drafts: Draft[]): Draft[] {
  const notices = drafts.filter((d) => d.cluster.records.every(isBookingNotice));
  const applied = new Set<Draft>();
  for (const notice of notices) {
    for (const f of notice.cluster.records) {
      for (const leg of drafts) {
        if (notices.includes(leg) || !f.bookingReference) continue;
        if (!leg.bookingReferences.includes(f.bookingReference)) continue;
        addStatus(leg, f, f.status);
        applied.add(notice);
      }
    }
  }
  return drafts.filter((d) => !applied.has(d));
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
  drafts.forEach((a, i) => {
    for (const b of drafts.slice(i + 1)) {
      if (!looksAlike(a, b)) continue;
      a.ambiguousWith.add(b);
      b.ambiguousWith.add(a);
    }
  });
}

import type { ExtractedFlight, FlightLeg, FlightTime } from '../shared/contracts';
import { isEcho, type Cluster } from './dedupe';
import { compareText } from './normalize';

/** A leg before it has an id, a trip and derived review fields. */
export type Resolved = Pick<
  FlightLeg,
  | 'flightNumber'
  | 'departureAirport'
  | 'departureTime'
  | 'arrivalAirport'
  | 'arrivalTime'
  | 'status'
  | 'sourceMessageIds'
  | 'bookingReferences'
  | 'statusHistory'
> & { conflicting: boolean };

const latest = <T>(records: ExtractedFlight[], read: (f: ExtractedFlight) => T | null): T | null =>
  records.reduce<T | null>((held, f) => read(f) ?? held, null);

/** Newer values win, but a date-only mention never erases a known time on the same day. */
function latestTime(
  records: ExtractedFlight[],
  read: (f: ExtractedFlight) => FlightTime | null,
): FlightTime | null {
  return records.reduce<FlightTime | null>((held, f) => {
    const next = read(f);
    if (!next) return held;
    if (held?.localTime && !next.localTime) {
      if (!next.localDate || next.localDate === held.localDate) return held;
    }
    return next;
  }, null);
}

/**
 * A cancellation that names no flight is believed for a listed flight only if an earlier email
 * already described that flight. Otherwise the listed flight may be the replacement.
 */
function unproven(records: ExtractedFlight[]): Set<ExtractedFlight> {
  const known = new Set<string>();
  const out = new Set<ExtractedFlight>();
  for (const f of records) {
    const listed = f.status === 'cancelled' && f.originalValues['statusTarget'] === 'listed';
    if (listed && ![...known].some((m) => m !== f.sourceMessageId)) out.add(f);
    // Another copy of such an email proves nothing more than the first.
    if (!listed) known.add(f.sourceMessageId);
  }
  return out;
}

/** Messages that leave it open which flight they mean: flag this leg and its whole booking. */
export function openQuestions(records: ExtractedFlight[]): string[] {
  const doubtful = unproven(records);
  return unique(
    records
      .filter((f) => doubtful.has(f) || f.originalValues['unsettled'] === 'booking')
      .map((f) => f.sourceMessageId),
  );
}

export const unique = (values: string[]) => [...new Set(values)].sort(compareText);

function history(records: ExtractedFlight[]): FlightLeg['statusHistory'] {
  const changes: FlightLeg['statusHistory'] = [];
  const doubtful = unproven(records);
  for (const f of records) {
    if (doubtful.has(f)) continue;
    // A forwarded or restated mention cannot revert a later status.
    if (changes.length && isEcho(f)) continue;
    if (changes.at(-1)?.status === f.status) continue;
    changes.push({ status: f.status, sourceMessageId: f.sourceMessageId, at: f.sourceReceivedAt });
  }
  return changes;
}

/** Confirmations that disagree on the schedule, with no notice of a change, need a human. */
function disagrees(records: ExtractedFlight[]): boolean {
  if (records.some((f) => f.status !== 'confirmed')) return false;
  return (['departureTime', 'arrivalTime'] as const).some((key) => {
    const seen = records.map((f) => f[key]?.localTime).filter(Boolean);
    return new Set(seen).size > 1;
  });
}

/** `records` must be oldest first. */
export function resolveCluster({ records }: Cluster): Resolved {
  const statusHistory = history(records);
  return {
    flightNumber: latest(records, (f) => f.flightNumber),
    departureAirport: latest(records, (f) => f.departureAirport),
    departureTime: latestTime(records, (f) => f.departureTime),
    arrivalAirport: latest(records, (f) => f.arrivalAirport),
    arrivalTime: latestTime(records, (f) => f.arrivalTime),
    status: statusHistory.at(-1)?.status ?? 'confirmed',
    sourceMessageIds: unique(records.map((f) => f.sourceMessageId)),
    bookingReferences: unique(records.flatMap((f) => f.bookingReference ?? [])),
    statusHistory,
    conflicting: disagrees(records),
  };
}

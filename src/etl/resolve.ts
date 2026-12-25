import type { ExtractedFlight, FlightLeg, FlightTime } from '../shared/contracts';
import { isForward, type Cluster } from './dedupe';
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

export const unique = (values: string[]) => [...new Set(values)].sort(compareText);

function history(records: ExtractedFlight[]): FlightLeg['statusHistory'] {
  const changes: FlightLeg['statusHistory'] = [];
  for (const f of records) {
    // A forwarded copy of an earlier email cannot revert a later status.
    if (changes.length && isForward(f)) continue;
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

import type { ExtractedFlight } from '../shared/contracts';
import { compareRecords, isBookingNotice, isFlightNotice } from './dedupe';
import { indexBy } from './index-by';
import { addStatus, type Draft } from './links';

const DAY = 86_400_000;

const isNotice = (d: Draft) =>
  d.cluster.records.every(isBookingNotice) || d.cluster.records.every(isFlightNotice);

/** The flights still ahead when the notice arrived: only the nearest day of them. */
function upcoming(legs: Draft[], receivedAt: string): Draft[] {
  // A day of slack covers the difference between the mail clock and the airport's date.
  const earliest = new Date(Date.parse(receivedAt) - DAY).toISOString().slice(0, 10);
  const ahead = legs.filter((l) => (l.departureTime?.localDate ?? '') >= earliest);
  const dates = ahead.map((l) => l.departureTime?.localDate ?? '').sort();
  return ahead.filter((l) => l.departureTime?.localDate === dates[0]);
}

/**
 * Applies notices that cannot be matched as flights: one naming only a booking covers every flight
 * under it, one naming only a flight number covers that booking's flight or else the next one.
 * A notice that finds no flight stays as its own partial leg.
 */
export function applyNotices(drafts: Draft[]): Draft[] {
  const flights = drafts.filter((d) => !isNotice(d));
  const byBooking = indexBy(flights, (d) => d.bookingReferences);
  const byNumber = indexBy(flights, (d) => [d.flightNumber]);
  const targetsOf = (f: ExtractedFlight): Draft[] => {
    if (!f.flightNumber) return byBooking(f.bookingReference);
    const numbered = byNumber(f.flightNumber);
    const booked = numbered.filter((l) => l.bookingReferences.includes(f.bookingReference ?? ''));
    return booked.length ? booked : upcoming(numbered, f.sourceReceivedAt);
  };
  const applied = new Set<Draft>();
  drafts
    .filter(isNotice)
    .flatMap((notice) => notice.cluster.records.map((record) => ({ notice, record })))
    .sort((a, b) => compareRecords(a.record, b.record))
    .forEach(({ notice, record }) => {
      for (const leg of targetsOf(record)) {
        addStatus(leg, record, record.status);
        applied.add(notice);
      }
    });
  return drafts.filter((d) => !applied.has(d));
}

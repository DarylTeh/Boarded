import type { ExtractedFlight } from '../shared/contracts';
import { compareRecords, doubtOf, isBookingNotice, isFlightNotice, isForward } from './dedupe';
import { indexBy } from './index-by';
import { addStatus, type Draft } from './links';
import { unique } from './resolve';

const DAY = 86_400_000;

const isNotice = (d: Draft) =>
  d.cluster.records.every(isBookingNotice) || d.cluster.records.every(isFlightNotice);

interface Target {
  legs: Draft[];
  /** False when the notice does not settle which flight it means: flag, never apply. */
  certain: boolean;
}

/** Legs that a notice with no identifying date or booking could be about. */
function possible(legs: Draft[], f: ExtractedFlight): Draft[] {
  const date = f.departureTime?.localDate;
  if (date) {
    return legs.filter((l) => {
      const other = l.departureTime?.localDate;
      return !other || Math.abs(Date.parse(other) - Date.parse(date)) <= 2 * DAY;
    });
  }
  // A forward can be any age; a direct notice concerns flights not yet flown when it arrived.
  if (isForward(f)) return legs;
  const earliest = new Date(Date.parse(f.sourceReceivedAt) - DAY).toISOString().slice(0, 10);
  return legs.filter((l) => (l.departureTime?.localDate ?? '9999') >= earliest);
}

function flag(leg: Draft, f: ExtractedFlight): void {
  leg.doubts.add(f.sourceMessageId);
  leg.sourceMessageIds = unique([...leg.sourceMessageIds, f.sourceMessageId]);
}

/**
 * Handles notices that could not be matched as flights. A status is applied only when the booking
 * settles which flight is meant; otherwise every flight it could mean is flagged for review. A
 * notice naming a flight stays as its own partial leg unless applied.
 */
export function applyNotices(drafts: Draft[]): Draft[] {
  const flights = drafts.filter((d) => !isNotice(d));
  const byBooking = indexBy(flights, (d) => d.bookingReferences);
  const byNumber = indexBy(flights, (d) => [d.flightNumber]);

  const targetOf = (f: ExtractedFlight): Target => {
    const stated = f.status !== 'confirmed' && !doubtOf(f);
    if (!f.flightNumber) {
      const legs = byBooking(f.bookingReference);
      const whole = f.originalValues['scope'] !== 'partial';
      return { legs, certain: stated && (whole || legs.length === 1) };
    }
    const numbered = byNumber(f.flightNumber);
    const booked = numbered.filter((l) => l.bookingReferences.includes(f.bookingReference ?? ''));
    if (booked.length && !f.departureTime) {
      return { legs: booked, certain: stated && booked.length === 1 };
    }
    return { legs: possible(numbered, f), certain: false };
  };

  const consumed = new Set<Draft>();
  drafts
    .filter(isNotice)
    .flatMap((notice) => notice.cluster.records.map((record) => ({ notice, record })))
    .sort((a, b) => compareRecords(a.record, b.record))
    .forEach(({ notice, record }) => {
      const { legs, certain } = targetOf(record);
      for (const leg of legs) {
        // A cancellation is never downgraded by a notice that does not name the flight.
        const downgrade = leg.status === 'cancelled' && record.status !== 'cancelled';
        if (certain && !downgrade) addStatus(leg, record, record.status);
        else flag(leg, record);
      }
      // A notice with no flight of its own has nothing left to show once it reaches the booking.
      if (legs.length && (certain || !record.flightNumber)) consumed.add(notice);
    });
  return drafts.filter((d) => !consumed.has(d));
}

import type {
  ExtractedFlight,
  FlightExtractor,
  MessageContent,
  MessageRef,
} from '../shared/contracts';
import { buildFlight, evidence, type MessageFacts } from './build';
import { htmlToText } from './html';
import { prepare } from './prepare';
import { senderRule } from './senders';
import { parseLabelled, parseLoose, type Parsed, type Replaced, type Segment } from './segments';
import { PRECEDENCE, readNotices, type StatusNotice } from './status';
import { parseAirport, parseBookingReference, parseFlightNumber } from './values';

const PROMOTION = /\b(sale|fares? from|book now|\d+% off|promo code)\b/i;
const CONTEXT = /\b(booking|booked|itinerary|e-?ticket|flight|boarding|reservation)\b/i;

/** A segment with a flight number or an airport is a row worth keeping. */
const identifies = (s: Segment) =>
  !!(parseFlightNumber(s.flight ?? '') || parseAirport(s.from ?? '') || parseAirport(s.to ?? ''));

/**
 * Partial rows are never dropped from mail known to be about a booking: a booking reference, a
 * known sender or another complete flight in the same message is enough to keep them.
 */
function parseSegments(lines: string[], trusted: boolean): Parsed {
  const labelled = parseLabelled(lines);
  const complete = labelled.segments.some((s) => evidence(s) >= 2);
  const usable = labelled.segments.filter(
    (s) => evidence(s) >= 2 || ((trusted || complete) && identifies(s)),
  );
  if (usable.length) return { ...labelled, segments: usable };
  const loose = parseLoose(lines);
  return { ...loose, segments: loose.segments.filter((s) => evidence(s) >= 2) };
}

/** A partial row for each flight a status sentence names that the message does not itemise. */
function namedNotices(notices: StatusNotice[], parsed: Parsed): Segment[] {
  const listed = new Set(parsed.segments.map((s) => parseFlightNumber(s.flight ?? '')));
  listed.add(parsed.replaced?.flightNumber ?? null);
  const rows = new Map<string, Segment>();
  for (const status of PRECEDENCE) {
    // "Changed" wording beside an itinerary usually names the flight being left behind.
    if (status === 'changed' && parsed.segments.length) continue;
    for (const notice of notices.filter((n) => n.status === status)) {
      for (const flight of notice.flights) {
        if (listed.has(flight)) continue;
        const row = rows.get(flight) ?? { flight, status };
        if (notice.date) row.date ??= notice.date;
        rows.set(flight, row);
      }
    }
  }
  return [...rows.values()];
}

/** Attaches the replaced flight to the first segment that is not that same flight. */
function replacementFor(segments: Segment[], replaced: Replaced | null): number {
  if (!replaced) return -1;
  return segments.findIndex((s) => {
    const flight = parseFlightNumber(s.flight ?? '');
    return !replaced.flightNumber || flight !== replaced.flightNumber || segments.length === 1;
  });
}

function extractBody(ref: MessageRef, body: string): ExtractedFlight[] {
  const { lines, forwarded, originalSender } = prepare(ref.subject, body);
  const text = lines.join('\n');
  const everything = `${ref.subject}\n${text}`;
  const bookingReference = parseBookingReference(text) ?? parseBookingReference(ref.subject);
  const sender = senderRule(ref.sender) ?? senderRule(originalSender ?? '');
  if (!bookingReference && !sender && !CONTEXT.test(everything)) return [];

  const parsed = parseSegments(lines, !!(bookingReference || sender));
  const itemised =
    parsed.labelled && parsed.segments.some((s) => parseFlightNumber(s.flight ?? ''));
  // "Book now" also appears in footers, so it only rejects mail that itemises no flight.
  if (!bookingReference && !itemised && PROMOTION.test(everything)) return [];
  const notices = readNotices(ref.subject, text);
  const facts: MessageFacts = {
    ref,
    bookingReference,
    notices,
    forwarded,
    ruleId: `${sender ?? 'generic'}.${parsed.labelled ? 'labelled' : 'loose'}`,
  };
  const replacing = replacementFor(parsed.segments, parsed.replaced);
  const segments = [...parsed.segments, ...namedNotices(notices, parsed)];
  const flights = segments.map((segment, i) =>
    buildFlight(segment, i, facts, i === replacing ? parsed.replaced : null),
  );
  // A cancellation naming only the booking is kept so it can be applied to that booking.
  const bookingCancelled = notices.some((n) => n.status === 'cancelled' && !n.flights.length);
  if (!flights.length && sender && bookingReference && bookingCancelled) {
    return [buildFlight({}, 0, { ...facts, ruleId: `${sender}.booking-notice` }, null)];
  }
  return flights;
}

const score = (flights: ExtractedFlight[]) =>
  flights.reduce((sum, f) => sum + 6 - f.missingFields.length, 0);

export function createFlightExtractor(): FlightExtractor {
  return {
    extract(ref: MessageRef, content: MessageContent): ExtractedFlight[] {
      const bodies = [content.text, content.html ? htmlToText(content.html) : null];
      const results = bodies.map((body) => (body?.trim() ? extractBody(ref, body) : []));
      // Multipart mail: keep whichever alternative yields more; plain text wins a tie.
      return results.reduce((best, next) => (score(next) > score(best) ? next : best), []);
    },
  };
}

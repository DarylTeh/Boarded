import type {
  ExtractedFlight,
  FlightExtractor,
  MessageContent,
  MessageRef,
} from '../shared/contracts';
import { buildFlight, evidence, type MessageFacts } from './build';
import { carrierOfSender } from './airlines';
import { findTime, slashOrder } from './datetime';
import { htmlToText } from './html';
import { prepare } from './prepare';
import { scanItinerary } from './scan';
import { senderRule } from './senders';
import { parseLabelled, parseLoose, type Parsed, type Replaced, type Segment } from './segments';
import { PRECEDENCE, readNotices, scopeNotices, type StatusNotice } from './status';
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

/** How much of an itinerary a reading recovered: whole flights first, then filled fields. */
function worth(segments: Segment[]): [number, number] {
  const whole = segments.filter((s) => evidence(s) === 4).length;
  const fields = segments.reduce(
    (sum, s) => sum + evidence(s) + (findTime(s.departure ?? '') ? 1 : 0) + (s.arrival ? 1 : 0),
    0,
  );
  return [whole, fields];
}

/**
 * Most airlines lay a flight out as a block of text with no labels. That reading replaces the
 * labelled one only when it recovers more of the itinerary.
 */
function preferScan(parsed: Parsed, lines: string[], ref: MessageRef): Parsed {
  const context = { reference: ref.receivedAt.slice(0, 10), slash: slashOrder(lines.join('\n')) };
  const scanned = scanItinerary(lines, context, carrierOfSender(ref.sender));
  if (!scanned.length) return parsed;
  const [whole, fields] = worth(scanned);
  const [heldWhole, heldFields] = worth(parsed.segments);
  // The labelled reading lists a flight twice, as it was and as it is; the block reading knows which.
  const numbers = (segments: Segment[]) => segments.map((s) => parseFlightNumber(s.flight ?? ''));
  const twice = (list: (string | null)[]) => list.some((n, i) => n && list.indexOf(n) !== i);
  const untangled =
    twice(numbers(parsed.segments)) && !twice(numbers(scanned)) && whole === scanned.length;
  const better =
    untangled || whole > heldWhole || (whole === heldWhole && fields > heldFields && whole > 0);
  // "Original flight / New flight" sections are read as one flight replacing another.
  const settled = parsed.replaced !== null && heldWhole > 0;
  if ((!better || settled) && parsed.segments.length) return parsed;
  return { segments: scanned, replaced: parsed.replaced, labelled: false, scanned: true };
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
        const row = rows.get(flight) ?? { flight };
        if (notice.date) row.date ??= notice.date;
        rows.set(flight, row);
      }
    }
  }
  return [...rows.values()];
}

/**
 * A status about no particular flight, in a message that lists none, is kept against the booking.
 * Without a booking reference only a plain statement from a known sender is worth a row.
 */
function bookingNotice(facts: MessageFacts, sender: string | null): ExtractedFlight | null {
  const general = facts.notices.filter((n) => !n.flights.length);
  if (!general.length) return null;
  // Beside a plain statement about a named flight, the rest is commentary on that flight.
  if (facts.notices.some((n) => n.certain && n.flights.length)) return null;
  if (!facts.bookingReference && !(sender && general.some((n) => n.certain))) return null;
  const about = { ...facts, notices: general, ruleId: `${sender ?? 'generic'}.booking-notice` };
  const flight = buildFlight({}, 'booking', about, null);
  const plain = general.filter((n) => n.certain);
  if (!(plain.length ? plain : general).some((n) => n.wholeBooking)) {
    flight.originalValues['scope'] = 'partial';
  }
  return flight;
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

  const parsed = preferScan(parseSegments(lines, !!(bookingReference || sender)), lines, ref);
  // "Book now" also appears in footers, so it only rejects mail that lays out no itinerary.
  const departureLine = lines.some((l) => /^(departure|departs|departing)\b[^:]{0,20}:/i.test(l));
  const itinerary =
    parsed.labelled &&
    parsed.segments.some(
      (s) => parseFlightNumber(s.flight ?? '') || (departureLine && evidence(s) >= 3),
    );
  if (!bookingReference && !itinerary && PROMOTION.test(everything)) return [];
  const notices = scopeNotices(readNotices(ref.subject, text), parsed.segments.length);
  const facts: MessageFacts = {
    ref,
    bookingReference,
    notices,
    forwarded,
    ruleId: `${sender ?? 'generic'}.${parsed.scanned ? 'block' : parsed.labelled ? 'labelled' : 'loose'}`,
  };
  const replacing = replacementFor(parsed.segments, parsed.replaced);
  const segments = [...parsed.segments, ...namedNotices(notices, parsed)];
  const flights = segments.map((segment, i) =>
    buildFlight(segment, i, facts, i === replacing ? parsed.replaced : null),
  );
  const general = parsed.segments.length ? null : bookingNotice(facts, sender);
  return general ? [...flights, general] : flights;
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

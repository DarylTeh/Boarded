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
import { readNotices } from './status';
import { parseBookingReference, parseFlightNumber } from './values';

const PROMOTION = /\b(sale|fares? from|book now|\d+% off|promo code)\b/i;
const CONTEXT = /\b(booking|booked|itinerary|e-?ticket|flight|boarding|reservation)\b/i;

function parseSegments(lines: string[]): Parsed {
  const labelled = parseLabelled(lines);
  const usable = labelled.segments.filter((s) => evidence(s) >= 2);
  if (usable.length) return { ...labelled, segments: usable };
  const loose = parseLoose(lines);
  return { ...loose, segments: loose.segments.filter((s) => evidence(s) >= 2) };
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
  if (!bookingReference && PROMOTION.test(everything)) return [];
  if (!bookingReference && !sender && !CONTEXT.test(everything)) return [];

  const parsed = parseSegments(lines);
  const notices = readNotices(ref.subject, text);
  const facts: MessageFacts = {
    ref,
    bookingReference,
    notices,
    forwarded,
    ruleId: `${sender ?? 'generic'}.${parsed.labelled ? 'labelled' : 'loose'}`,
  };
  const replacing = replacementFor(parsed.segments, parsed.replaced);
  const flights = parsed.segments.map((segment, i) =>
    buildFlight(segment, i, facts, i === replacing ? parsed.replaced : null),
  );
  // A cancellation naming only the booking is kept so it can be applied to that booking.
  const bookingCancelled = notices.some((n) => n.status === 'cancelled');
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

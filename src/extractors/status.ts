/**
 * Status wording fails safe. Only the explicit forms in status-forms.ts change a status. Any other
 * mention of a status that is not clearly boilerplate is "uncertain": it flags the flight for
 * review and leaves its status alone.
 */
import { findDate } from './datetime';
import { assertionIn, type NoticeStatus } from './status-forms';
import { flightNumbersIn } from './values';

export type { NoticeStatus };

export interface StatusNotice {
  status: NoticeStatus;
  certain: boolean;
  /** Flights the sentence names; empty means it does not say which. */
  flights: string[];
  /** Departure date, only when the sentence says the flight is "on" it. */
  date: string | null;
  /** The sentence speaks of the whole booking, not of one flight in it. */
  wholeBooking: boolean;
}

/** Product names and generic plurals that contain status words without reporting a status. */
const NOUN_BOILERPLATE =
  /\b(free cancell?ation|(cancell?ation|delay|change)s? (policy|policies|insurance|protection|fees?|charges?|cover|terms|waiver)|delays|cancell?ations)\b/gi;

/** Conditions and general rules: these describe what would happen, not what did. */
const HARD_CONDITION =
  /\b(if|in case|in the event|unless|whether|should (your|the|a|this|any|you))\b|^(where|once|when)\b|\b(any|a) (flight|booking|ticket) (that|which)\b|\bany (flight|booking|ticket)s?\b/i;
/** "may" is matched in lower case only, so that dates in May are not read as hedging. */
const SOFT_CONDITION = /\b([Ww]hen|[Mm]ight|may|[Cc]ould|[Ww]ould)\b/;
const GENERIC = /\b(can|policy|policies|terms|insurance|protection)\b/i;
const POLICY = /\b(policy|policies|terms|insurance|protection)\b/i;
const ABOUT_THIS_BOOKING = /\byour (flight|booking)\b[^,.]{0,20}\b(has|is|was)\b/i;
/** Self-service instructions, not news. */
const OPTION =
  /^\W*(to|how to) (make (a )?)?(change|cancel)|\byou (can|may|could) (still )?(make (a )?)?(change|cancel)/i;

/** Deliberately broad: a hit that is not an explicit form only ever raises a review flag. */
const SIGNALS: [NoticeStatus, RegExp][] = [
  [
    'cancelled',
    /\b(cancell?(ed|ation)|cancell?ing|(need|needs|had|have|has|forced|going|decided) to cancel|cancel(s|led)? (your|this|the) (flight|booking)|(will not|won['’]t|not) (be )?operat(e|ing)|no longer operating|called off)\b/i,
  ],
  [
    'changed',
    /\b(rebooked|rescheduled|retimed|new flight|(schedule|itinerary|flight) (change|update)d?|change[sd]? (to|in) (your|the) (flight|booking|itinerary|schedule|departure)|((has|have)( been)?|['’](s|ve)( been)?) (\w+ly )?(changed|replaced|moved)|(changed|moved) your (flight|booking|departure))\b/i,
  ],
  ['delayed', /\b(delay(ed)?|postponed|running late|pushed back|new departure time)\b/i],
];

export const PRECEDENCE: NoticeStatus[] = ['cancelled', 'changed', 'delayed'];

export const sentencesOf = (text: string): string[] =>
  text
    // Rejoin hard-wrapped prose before splitting.
    .replace(/([a-z,])\n(?=[a-z])/g, '$1 ')
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

export interface Verdict {
  status: NoticeStatus;
  certain: boolean;
  wholeBooking: boolean;
}

const WHOLE = /\b(booking|reservation|itinerary|trip|all (of )?(your )?flights)\b/i;
const PART = /\b(return|outbound|inbound|connecting|one of|segment|leg|first|second)\b/i;

/** A status word that is not an explicit statement: news worth checking, or boilerplate? */
function isBoilerplate(text: string, at: number): boolean {
  const clause = text.slice(0, at).split(/[,;:]/).at(-1)?.trim() ?? '';
  if (HARD_CONDITION.test(clause) || OPTION.test(text)) return true;
  const specific = flightNumbersIn(text).length > 0 || ABOUT_THIS_BOOKING.test(text);
  if (specific) return false;
  if (POLICY.test(text)) return true;
  if (HARD_CONDITION.test(text.slice(0, at))) return false;
  return [HARD_CONDITION, SOFT_CONDITION, GENERIC].some((p) => p.test(text));
}

export function classify(sentence: string): Verdict | null {
  const text = sentence.replace(NOUN_BOILERPLATE, ' ').trim();
  const stated = assertionIn(text);
  if (stated) {
    const hedged =
      HARD_CONDITION.test(stated.rest) || SOFT_CONDITION.test(stated.rest) || text.endsWith('?');
    if (!hedged) {
      return { status: stated.status, certain: true, wholeBooking: stated.wholeBooking };
    }
  }
  for (const [status, signal] of SIGNALS) {
    const found = signal.exec(text);
    if (!found || isBoilerplate(text, found.index)) continue;
    return { status, certain: false, wholeBooking: WHOLE.test(text) && !PART.test(text) };
  }
  return null;
}

function dateAfterOn(sentence: string): string | null {
  const after = /\bon\s+(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(.{6,20})/i.exec(sentence);
  return after ? (findDate(after[1] ?? '')?.date ?? null) : null;
}

export function readNotices(subject: string, body: string): StatusNotice[] {
  const plainSubject = subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, '');
  return [plainSubject, ...sentencesOf(body)].flatMap((sentence) => {
    const verdict = classify(sentence);
    if (!verdict) return [];
    return { ...verdict, flights: flightNumbersIn(sentence), date: dateAfterOn(sentence) };
  });
}

/**
 * Settles notices that name no flight. Beside a named flight of the same status they restate it;
 * in a message listing several flights they cannot say which one is meant.
 */
export function scopeNotices(notices: StatusNotice[], listed: number): StatusNotice[] {
  const named = new Set(notices.filter((n) => n.certain && n.flights.length).map((n) => n.status));
  return notices.flatMap((n) => {
    if (n.flights.length || n.wholeBooking) return n;
    if (named.has(n.status)) return [];
    return { ...n, certain: n.certain && listed < 2 };
  });
}

/** The status plainly asserted for a flight, and any status only hinted at. */
export function statusFor(
  flight: string | null,
  notices: StatusNotice[],
): { status: NoticeStatus; doubt: NoticeStatus | null } {
  const relevant = notices.filter(
    (n) => !n.flights.length || (flight && n.flights.includes(flight)),
  );
  const find = (certain: boolean) =>
    PRECEDENCE.find((s) => relevant.some((n) => n.status === s && n.certain === certain));
  const status = find(true) ?? 'confirmed';
  const doubt = find(false);
  return { status, doubt: doubt && doubt !== status ? doubt : null };
}

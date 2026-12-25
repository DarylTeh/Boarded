/**
 * Status wording is classified to fail safe: a change is applied only when the sentence plainly
 * asserts it. Any other mention of a status word that is not clearly boilerplate is "uncertain",
 * which flags the flight for review and leaves its status alone.
 */
import type { FlightStatus } from '../shared/contracts';
import { findDate } from './datetime';
import { flightNumbersIn } from './values';

export type NoticeStatus = Extract<FlightStatus, 'confirmed' | 'delayed' | 'cancelled' | 'changed'>;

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
  /\b(free cancell?ation|(cancell?ation|delay)s? (policy|policies|insurance|protection|fees?|charges?|cover|terms|waiver)|delays|cancell?ations)\b/gi;

const HARD_CONDITION =
  /\b(if|in case|in the event|unless|whether|should (your|the|a|this|any|you))\b/i;
/** "may" is matched in lower case only, so that dates in May are not read as hedging. */
const SOFT_CONDITION = /\b([Ww]hen|[Mm]ight|may|[Cc]ould|[Ww]ould)\b/;
const GENERIC = /\b(can|policy|policies|terms|insurance|protection)\b/i;
const ABOUT_THIS_BOOKING = /\byour (flight|booking)\b[^,.]{0,20}\b(has|is|was)\b/i;

/** Words allowed between an auxiliary and its participle. Negations are deliberately absent. */
const ADVERBS =
  '(?:\\s+(?:now|also|been|just|since|officially|(?!likely|possibly|only\\b)\\w+ly))*';
const AUXILIARY = `(?:\\b(?:has|have|is|was|are|were)|['’](?:s|ve))${ADVERBS}\\s+`;
const OPENING =
  '^\\W*(?:(?:important|urgent|notice|update|alert)\\W+)?(?:your )?(?:flight |booking )?(?:status\\W+)?';
const FLIGHT_REF =
  '\\b(?:flight|(?:[A-Z][A-Z0-9]|[0-9][A-Z])\\s?\\d{1,4})(?:\\s*\\([^)]*\\))?[\\s:–-]*';

const asserts = (words: string) =>
  [AUXILIARY, OPENING, FLIGHT_REF].map((lead) => `${lead}(?:${words})\\b`).join('|');

const RULES: { status: NoticeStatus; signal: RegExp; assertion: RegExp }[] = [
  {
    status: 'cancelled',
    signal:
      /\b(cancell?(ed|ation)|cancell?ing|had to cancel|will not operate|no longer operating)\b/i,
    assertion: new RegExp(
      `${asserts('cancell?ed')}|\\bcancell?ation (notice|confirmation|of (your |the )?(flight|booking))\\b|\\bnotice of cancell?ation\\b`,
      'i',
    ),
  },
  {
    status: 'changed',
    signal:
      /\b(rebooked|rescheduled|retimed|schedule change|new flight|(itinerary|schedule) (change|update)d?|(has|have) been (\w+ly )?(changed|replaced|moved)|(has|have) (\w+ly )?changed)\b/i,
    assertion: new RegExp(
      `${asserts('rebooked|rescheduled|retimed|changed|replaced|moved')}|\\b(schedule change|new flight|itinerary (change|update))`,
      'i',
    ),
  },
  {
    status: 'delayed',
    signal: /\b(delay(ed)?|postponed|running late|pushed back|new departure time)\b/i,
    assertion: new RegExp(`${asserts('delayed|postponed|delay')}|\\bnew departure time\\b`, 'i'),
  },
];

export const PRECEDENCE: NoticeStatus[] = ['cancelled', 'changed', 'delayed'];

export const sentencesOf = (text: string): string[] =>
  text
    // Rejoin hard-wrapped prose before splitting.
    .replace(/([a-z,])\n(?=[a-z])/g, '$1 ')
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

type Verdict = 'certain' | 'uncertain' | 'boilerplate';

const POLICY = /\b(policy|policies|terms|insurance|protection)\b/i;

function judge(text: string, assertion: RegExpExecArray | null, at: number): Verdict {
  const lead = text.slice(0, at);
  if (HARD_CONDITION.test(lead.split(/[,;:]/).at(-1) ?? '')) return 'boilerplate';
  const specific = flightNumbersIn(text).length > 0 || ABOUT_THIS_BOOKING.test(text);
  if (!specific && POLICY.test(text)) return 'boilerplate';
  // A condition in an earlier clause may or may not govern these words.
  if (HARD_CONDITION.test(lead)) return 'uncertain';
  if (assertion) {
    return SOFT_CONDITION.test(lead) || text.endsWith('?') ? 'uncertain' : 'certain';
  }
  const hedged = [HARD_CONDITION, SOFT_CONDITION, GENERIC].some((p) => p.test(text));
  return !hedged || specific ? 'uncertain' : 'boilerplate';
}

export function classify(sentence: string): { status: NoticeStatus; certain: boolean } | null {
  const text = sentence.replace(NOUN_BOILERPLATE, ' ').trim();
  let doubtful: NoticeStatus | null = null;
  for (const { status, signal, assertion } of RULES) {
    const found = signal.exec(text);
    if (!found) continue;
    const asserted = assertion.exec(text);
    const verdict = judge(text, asserted, (asserted ?? found).index);
    if (verdict === 'certain') return { status, certain: true };
    if (verdict === 'uncertain') doubtful ??= status;
  }
  return doubtful ? { status: doubtful, certain: false } : null;
}

const WHOLE = /\b(booking|reservation|itinerary|trip|all (of )?(your )?flights)\b/i;
const PART = /\b(return|outbound|inbound|connecting|one of|segment|leg|first|second)\b/i;

function dateAfterOn(sentence: string): string | null {
  const after = /\bon\s+(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(.{6,20})/i.exec(sentence);
  return after ? (findDate(after[1] ?? '')?.date ?? null) : null;
}

export function readNotices(subject: string, body: string): StatusNotice[] {
  const plainSubject = subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, '');
  return [plainSubject, ...sentencesOf(body)].flatMap((sentence) => {
    const verdict = classify(sentence);
    if (!verdict) return [];
    return {
      ...verdict,
      flights: flightNumbersIn(sentence),
      date: dateAfterOn(sentence),
      wholeBooking: WHOLE.test(sentence) && !PART.test(sentence),
    };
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

import type { FlightStatus } from '../shared/contracts';
import { findDate } from './datetime';
import { flightNumbersIn } from './values';

export type NoticeStatus = Extract<FlightStatus, 'confirmed' | 'delayed' | 'cancelled' | 'changed'>;

export interface StatusNotice {
  status: NoticeStatus;
  /** Flights the sentence names; empty means the whole message. */
  flights: string[];
  /** Departure date, only when the sentence says the flight is "on" it. */
  date: string | null;
}

/** Product and policy names that contain status words without reporting a status. */
const NOUN_BOILERPLATE =
  /\b(free cancell?ation|(cancell?ation|delay)s? (policy|policies|insurance|protection|fees?|charges?|cover|terms|waiver))\b/gi;

/** Conditional wording, when it comes before the status words, makes them hypothetical. */
const CONDITIONAL =
  /\b(if|in case|in the event|should your|unless|whether|might|can|could|policy|policies|terms)\b/i;

const RULES: { status: NoticeStatus; pattern: RegExp }[] = [
  {
    status: 'cancelled',
    pattern:
      /\b((has|have) been|is|was|are|were) cancell?ed\b|^\s*(flight )?cancell?(ed|ation)\b(?!\s*(polic|fee))|\bcancellation (notice|confirmation)\b/i,
  },
  {
    status: 'changed',
    pattern:
      /\brebooked\b|\brescheduled\b|\bschedule change\b|\b(has|have) been (changed|replaced|moved)\b|\bnew flight\b|\bitinerary (change|update)/i,
  },
  {
    status: 'delayed',
    pattern: /\b(is|been|now) delayed\b|^\s*(flight )?delay(ed)?\b|\bnew departure time\b/i,
  },
];

export const sentencesOf = (text: string): string[] =>
  text
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Lower case only, so that dates in May are not read as hedging. */
const HEDGE = /\bmay\b/;

export function statusOf(sentence: string): NoticeStatus | null {
  const text = sentence.replace(NOUN_BOILERPLATE, ' ');
  for (const { status, pattern } of RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    const lead = text.slice(0, match.index + match[0].length);
    if (!CONDITIONAL.test(lead) && !HEDGE.test(lead)) return status;
  }
  return null;
}

/** Two-letter words and aircraft types that look like flight numbers in running text. */
const NOT_A_FLIGHT = /^((AT|BY|IN|ON|TO|OF|IS|AS|UP|NO|OR)\d+|A3[1-8]0|B7[0-9]7)$/;

function dateAfterOn(sentence: string): string | null {
  const after = /\bon\s+(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(.{6,20})/i.exec(sentence);
  return after ? (findDate(after[1] ?? '')?.date ?? null) : null;
}

export function readNotices(subject: string, body: string): StatusNotice[] {
  const plainSubject = subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, '');
  const notices: StatusNotice[] = [];
  for (const sentence of [plainSubject, ...sentencesOf(body)]) {
    const status = statusOf(sentence);
    if (!status) continue;
    const flights = flightNumbersIn(sentence).filter((f) => !NOT_A_FLIGHT.test(f));
    notices.push({ status, flights, date: dateAfterOn(sentence) });
  }
  return notices;
}

export const PRECEDENCE: NoticeStatus[] = ['cancelled', 'changed', 'delayed'];

export function statusFor(flight: string | null, notices: StatusNotice[]): NoticeStatus {
  const relevant = notices.filter(
    (n) => !n.flights.length || (flight && n.flights.includes(flight)),
  );
  return PRECEDENCE.find((s) => relevant.some((n) => n.status === s)) ?? 'confirmed';
}

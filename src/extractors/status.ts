import type { FlightStatus } from '../shared/contracts';
import { flightNumbersIn } from './values';

export type NoticeStatus = Extract<FlightStatus, 'confirmed' | 'delayed' | 'cancelled' | 'changed'>;

export interface StatusNotice {
  status: NoticeStatus;
  /** Flights the sentence names; empty means the whole message. */
  flights: string[];
}

/** Conditional or policy wording is boilerplate, not a statement about this booking. */
const BOILERPLATE =
  /\b(if|in case|in the event|should your|might|can|could|policy|policies|insurance|protection|free cancellation|cancellation (fee|charge|cover)s?|terms)\b/i;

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
  if (BOILERPLATE.test(sentence) || HEDGE.test(sentence)) return null;
  return RULES.find((r) => r.pattern.test(sentence))?.status ?? null;
}

export function readNotices(subject: string, body: string): StatusNotice[] {
  const plainSubject = subject.replace(/^\s*((fwd?|re)\s*:\s*)+/i, '');
  const notices: StatusNotice[] = [];
  for (const sentence of [plainSubject, ...sentencesOf(body)]) {
    const status = statusOf(sentence);
    if (status) notices.push({ status, flights: flightNumbersIn(sentence) });
  }
  return notices;
}

const PRECEDENCE: NoticeStatus[] = ['cancelled', 'changed', 'delayed'];

export function statusFor(flight: string | null, notices: StatusNotice[]): NoticeStatus {
  const relevant = notices.filter(
    (n) => !n.flights.length || (flight && n.flights.includes(flight)),
  );
  return PRECEDENCE.find((s) => relevant.some((n) => n.status === s)) ?? 'confirmed';
}

/**
 * The only wording allowed to change a flight's status by itself. Every form is anchored at the
 * start of the sentence and names the flight or the booking as its subject. Anything else that
 * mentions a status is at most a review flag.
 */
import type { FlightStatus } from '../shared/contracts';
import { AIRLINE_NAMES } from './airlines';
import { flightNumbersIn } from './values';

export type NoticeStatus = Extract<FlightStatus, 'confirmed' | 'delayed' | 'cancelled' | 'changed'>;

export interface Assertion {
  status: NoticeStatus;
  wholeBooking: boolean;
  /** The flight number the statement is about, as written; null when it names none. */
  subject: string | null;
  /** Text after the matched words, still to be checked for conditions. */
  rest: string;
}

const NUMBER = '(?:[A-Z][A-Z0-9]|[0-9][A-Z])\\s?\\d{1,4}';
const PREFIX =
  '^\\W*(?:(?:important|urgent|notice|update|alert)\\W+)?' +
  '(?:(?:unfortunately|regrettably|sorry),?\\s+)?' +
  // "Due to a change in our flight schedule, ..."
  '(?:(?:due to|because of|owing to) [^,.;]{3,60},\\s+)?' +
  "(?:(?:we(?:['’]re| are)? (?:sorry|regret)(?: to (?:inform|tell|advise) you| to let you know)?|we (?:can )?confirm" +
  "|please (?:note|be advised)|we(?:['’]re| are) writing to (?:let you know|inform you))" +
  '(?:,|\\s+that)?\\s+)?(?:(?:unfortunately|regrettably),?\\s+)?';

const WHOLE =
  '(?<whole>booking|reservation|itinerary|trip|all (?:of )?(?:your )?flights|(?<=your )flights)';
const SUBJECT =
  // "your Scoot flight TR898": an airline's own name may sit before the word "flight".
  `(?:(?:your|the|this)\\s+)?(?:(?:${AIRLINE_NAMES})\\s+)?(?:(?:flight\\s+)?(?<num>${NUMBER})|flight|` +
  `${WHOLE}(?:\\s+(?=[A-Z]*\\d)[A-Z0-9]{6}\\b)?)`;
/** Route and date qualifiers. "on" must be followed by a date, so "on booking X" does not match. */
const QUALIFIERS =
  '(?:\\s*\\([^)]*\\))?(?:\\s+from\\s+[^,.;]{2,60}?)?(?:\\s+to\\s+[^,.;]{2,60}?)?' +
  '(?:\\s+on\\s+(?:[A-Za-z]{3,9},?\\s+)?(?:\\d{1,2}[\\s/.-]|\\d{4}-|[A-Z][a-z]{2,8}\\s\\d)(?:[^.;]|\\.(?=\\d)){0,16}?)?';
/** Negations and hedges are deliberately absent. */
const ADVERBS =
  '(?:\\s+(?:now|also|been|just|since|officially|(?!(?:likely|possibly|potentially|probably|nearly|reportedly|apparently|only)\\b)\\w+ly))*';
const AUXILIARY = `(?:\\s+(?:has|have|is|was|are|were)\\b|['’]s\\b)${ADVERBS}`;
const HEADLINE_END = '(?=\\s*(?:$|[.!]|[:–—(-]|on\\s+\\d))';

const VERBS: [NoticeStatus, string][] = [
  ['cancelled', 'cancell?ed'],
  ['delayed', 'delayed|postponed'],
  ['changed', 'rescheduled|retimed|rebooked|replaced|changed|moved'],
];

interface Form {
  status: NoticeStatus;
  pattern: RegExp;
}

const form = (status: NoticeStatus, source: string): Form => ({
  status,
  pattern: new RegExp(source, 'i'),
});

const FORMS: Form[] = [
  ...VERBS.flatMap(([status, verb]) => [
    // "Your flight SQ638 has unfortunately been cancelled"
    form(status, `${PREFIX}(?:that\\s+)?${SUBJECT}${QUALIFIERS}${AUXILIARY}\\s+(?:${verb})\\b`),
    // "We've cancelled your flight"
    form(status, `${PREFIX}we(?:\\s+have|['’]ve)${ADVERBS}\\s+(?:${verb})\\s+${SUBJECT}\\b`),
    // "Flight SQ638 cancelled"
    form(status, `${PREFIX}(?:flight\\s+)?(?<num>${NUMBER})\\s+(?:${verb})${HEADLINE_END}`),
    // "Status: Cancelled", "Cancelled: CX734 on 05 May"
    form(status, `^\\W*(?:flight\\s+)?status\\s*:\\s*(?:${verb})\\s*[.!]?$`),
    form(
      status,
      `^\\W*(?:flight\\s+)?(?:${verb})\\s*:\\s*` +
        `(?:(?:your\\s+)?(?:flight\\s+)?(?<num>${NUMBER})|$|your\\s+(?:flight|${WHOLE}))`,
    ),
  ]),
  // "We've had to cancel your flight"
  form('cancelled', `${PREFIX}we(?:\\s+have|['’]ve)?\\s+had\\s+to\\s+cancel\\s+${SUBJECT}\\b`),
  form(
    'cancelled',
    `^\\W*(?:flight |booking )?cancell?ation (?:notice|confirmation)${HEADLINE_END}`,
  ),
  form('delayed', `${PREFIX}${SUBJECT}${QUALIFIERS}\\s+has a new departure time\\b`),
  form('delayed', `^\\W*new departure time${HEADLINE_END}`),
  form('changed', `${PREFIX}you(?:\\s+have|['’]ve)${ADVERBS}\\s+rebooked\\b`),
  // "The schedule of your flight from Singapore to Amsterdam has changed"
  form(
    'changed',
    `${PREFIX}(?:that\\s+)?the\\s+(?:schedule|timings?|times?|departure times?)\\s+(?:of|for)\\s+${SUBJECT}${QUALIFIERS}\\s+ha(?:s|ve)\\s+(?:been\\s+)?changed\\b`,
  ),
  form(
    'changed',
    `^\\W*(?:important\\W+)?(?:schedule|itinerary|flight) change(?: to your (?:flight|booking))?(?=\\s*(?:$|[.!]|[–—-]))`,
  ),
];

export function assertionIn(sentence: string): Assertion | null {
  for (const { status, pattern } of FORMS) {
    const match = pattern.exec(sentence);
    if (!match) continue;
    const written = match.groups?.['num'] ?? null;
    const subject = written ? (flightNumbersIn(`flight ${written}`)[0] ?? null) : null;
    // The pattern ignores case, so "on 12" can pose as a number: such a match is not a flight.
    if (written && !subject) continue;
    return {
      status,
      wholeBooking: !!match.groups?.['whole'],
      subject,
      rest: sentence.slice(match[0].length),
    };
  }
  return null;
}

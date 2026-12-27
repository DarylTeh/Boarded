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

/** Product names that contain status words without reporting a status. */
const NOUN_BOILERPLATE =
  /\b(free cancell?ation|(cancell?ation|delay|change)s? (policy|policies|insurance|protection|fees?|charges?|cover|terms|waiver))\b/gi;

/** Conditions and general rules: these describe what would happen, not what did. */
const HARD_CONDITION =
  /\b(if|in case|in the event|unless|whether|should (your|the|a|this|any|you))\b|^(where|once|when)\b|\b(any|a) (flight|booking|ticket) (that|which)\b|\bany (flight|booking|ticket)s?\b/i;
/** Words just before a status word that make it general advice: "any changes", "avoid delays". */
const GENERAL_LEAD = /\b(any|avoid|possible|potential|future|unexpected)\s*$/i;
/** "may" is matched in lower case only, so that dates in May are not read as hedging. */
const SOFT_CONDITION = /\b([Ww]hen|[Mm]ight|may|[Cc]ould|[Ww]ould)\b/;
const GENERIC = /\b(can|policy|policies|terms|insurance|protection)\b/i;
const POLICY = /\b(policy|policies|terms|insurance|protection)\b/i;
/** The sentence is about this customer's own travel. */
const SPECIFIC = /\b(your|this) (flight|booking|reservation|trip|itinerary|departure|journey)\b/i;
/** Self-service instructions, not news. */
const OPTION =
  /^\W*(to|how to|want to|wish to|need to|would like to)\b[^.]*\b(change|cancel)|\byou (can|may|could) (still )?(make (a )?)?(change|cancel)|\b(change or cancel|cancel or change)\b/i;
/** A change of gate, seat or meal is not a change to the flight. */
const NOT_THE_SCHEDULE = /\b(gate|terminal|stand|seat|meal|baggage|belt)\b/i;
const BARE_PLURAL = /^(delays|cancell?ations)$/i;
/** A fare-rule line such as "Flight change: Allowed with fee". */
const FARE_RULE =
  /^\W*[\w ]{0,30}\b(changes?|cancell?ations?|refunds?)\s*:.*\b(allowed|permitted|refundable|fees?|free|charges?|penalt(y|ies))\b/i;

/** Deliberately broad: a hit that is not an explicit form only ever raises a review flag. */
const SIGNALS: [NoticeStatus, RegExp][] = [
  [
    'cancelled',
    /\b(cancell?(ed|ations?)|cancell?ing|(need|needs|had|have|has|forced|going|decided) to cancel|cancel(s|led)? (your|this|the) (flight|booking)|(will not|won['’]t|not) (be )?operat(e|ing)|no longer (be )?operat(e|ing)|called off)\b/i,
  ],
  [
    'changed',
    /\b(rebooked|rescheduled|retimed|new flight|brought forward|disrupt(ed|ion)|(flight )?time change|(updated|revised|new) itinerary|(schedule|itinerary|flight) (change|update)d?|change[sd]? (to|in) (your|the) (flight|booking|itinerary|schedule|departure)|((has|have)( been)?|['’](s|ve)( been)?) (\w+ly )?(changed|replaced|moved)|(changed|moved) your (flight|booking|departure))\b/i,
  ],
  [
    'delayed',
    /\b(delay(ed|s|ing)?|postponed|running late|pushed back|(new|revised|updated) (departure|arrival) time|(will )?now (depart|leave|arrive)s?|(departure|arrival) time\b[^.]{0,40}\b(is now|has changed|has been (changed|updated|revised)|updated))\b/i,
  ],
];

export const PRECEDENCE: NoticeStatus[] = ['cancelled', 'changed', 'delayed'];

export const sentencesOf = (text: string): string[] =>
  text
    // Rejoin hard-wrapped prose before splitting.
    .replace(/([a-z,])\n(?=[a-z])/g, '$1 ')
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/** A line that opens a list of conditions: "You are entitled to a refund if:". */
const INTRODUCER =
  /\b(if|when|where|unless|in case|in the event|following|covered|entitled|eligible|appl(y|ies))\b[^.!?]*:\s*$/i;
/** Without the colon it may be wrapped prose, so it opens a list only before a bullet. */
const DANGLING = /\b(if|when|where|unless)\s*$/i;
const BULLET = /^(?:[-*•·–—▪◦]|\d{1,2}[.)])\s+/;
/** Lines after an introducer that are doubted while no list item has appeared yet. */
const LIST_REACH = 4;

/** "item": a condition in a list, never news. "near": inside a list, so not to be trusted. */
export type ListContext = 'item' | 'near' | null;

/**
 * Sentences with their list context. A list item starts a line, so it reads like a statement of
 * its own although the line before ("... if:") makes it a condition.
 */
export function sentencesIn(text: string): { text: string; list: ListContext }[] {
  const lines = text.split('\n').map((l) => l.trim());
  const context: ListContext[] = [];
  let open = 0;
  let started = false;
  lines.forEach((line, i) => {
    const bullet = BULLET.test(line);
    const item = open > 0 && (bullet || /^[a-z]/.test(line));
    // Blank lines are gone by now, so a list ends at the first line that is not an item.
    if (!line || (open > 0 && started && !item)) open = 0;
    const sibling = bullet && [lines[i - 1], lines[i + 1]].some((l) => BULLET.test(l ?? ''));
    if (open > 0) context.push(item ? 'item' : 'near');
    else context.push(sibling ? 'near' : null);
    started = open > 0 && (started || item);
    if (INTRODUCER.test(line) || (DANGLING.test(line) && BULLET.test(lines[i + 1] ?? ''))) {
      open = LIST_REACH;
      started = false;
    } else if (open > 0 && !started) open -= 1;
  });
  const out: { text: string; list: ListContext }[] = [];
  lines.forEach((line, i) => {
    const list = context[i] ?? null;
    const previous = out.at(-1);
    // Rejoin hard-wrapped prose, as sentencesOf does, but never across a list boundary.
    const wrapped =
      previous && i > 0 && list === context[i - 1] && /[a-z,]$/.test(lines[i - 1] ?? '');
    // A line that stops on a joining word was cut by the wrap, whatever the next one starts with.
    const cut =
      / (?:to|the|a|an|of|from|for|and|in|on|at|your|our|with|that|has|have|been|is|are|was|will)$/.test(
        lines[i - 1] ?? '',
      );
    if (wrapped && (/^[a-z]/.test(line) || (cut && /^[A-Z][a-z]/.test(line)))) {
      const [head, ...rest] = line.split(/(?<=[.!?])\s+/);
      previous.text += ` ${head}`;
      out.push(...rest.filter(Boolean).map((t) => ({ text: t, list })));
      return;
    }
    for (const t of line.split(/(?<=[.!?])\s+/)) if (t.trim()) out.push({ text: t.trim(), list });
  });
  return out;
}

export interface Verdict {
  status: NoticeStatus;
  certain: boolean;
  wholeBooking: boolean;
  /** The flight an explicit statement is about; undefined for a mere mention. */
  subject?: string | null;
}

const WHOLE = /\b(booking|reservation|itinerary|trip|all (of )?(your )?flights)\b/i;
const PART = /\b(return|outbound|inbound|connecting|one of|segment|leg|first|second)\b/i;
const CLAUSE_END = /[,;:]|\s(?:and|but)\s/;

/** A status word that is not an explicit statement: news worth checking, or boilerplate? */
function isBoilerplate(text: string, found: RegExpExecArray): boolean {
  const lead =
    text
      .slice(0, found.index)
      .split(/[,;:]|\sbut\s/)
      .at(-1)
      ?.trim() ?? '';
  const tail = text.slice(found.index).split(/[,;:]|\sbut\s/)[0] ?? '';
  // Conditions and instructions count only in the clause that holds the status word.
  if (HARD_CONDITION.test(lead) || GENERAL_LEAD.test(lead)) return true;
  if (OPTION.test(`${lead} ${tail}`)) return true;
  // A sentence about this customer's flight is never thrown away.
  if (flightNumbersIn(text).length > 0 || SPECIFIC.test(text)) return false;
  if (BARE_PLURAL.test(found[0]) || POLICY.test(text)) return true;
  if (HARD_CONDITION.test(text.slice(0, found.index))) return false;
  return [HARD_CONDITION, SOFT_CONDITION, GENERIC].some((p) => p.test(text));
}

/** "This rate cannot be changed or cancelled": a condition of sale, never news. */
const NOT_ALLOWED =
  /\b(?:cannot|can['’]t|may not|can not) be (?:changed|cancell?ed|refunded|amended)\b/i;

export function classify(sentence: string): Verdict | null {
  if (FARE_RULE.test(sentence) || NOT_ALLOWED.test(sentence)) return null;
  const text = sentence.replace(NOUN_BOILERPLATE, ' ').trim();
  const stated = assertionIn(text);
  if (stated) {
    // Only what directly follows the statement can qualify it; a later clause is separate news.
    const next = (stated.rest.split(CLAUSE_END)[0] ?? '').trim();
    const hedged =
      HARD_CONDITION.test(next) ||
      SOFT_CONDITION.test(next) ||
      text.endsWith('?') ||
      (stated.status === 'changed' && NOT_THE_SCHEDULE.test(next));
    const { status, wholeBooking, subject } = stated;
    return { status, certain: !hedged, wholeBooking, subject };
  }
  for (const [status, signal] of SIGNALS) {
    const found = signal.exec(text);
    if (!found || isBoilerplate(text, found)) continue;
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
  const sentences = [{ text: plainSubject, list: null }, ...sentencesIn(body)];
  return sentences.flatMap(({ text: sentence, list }): StatusNotice[] => {
    const verdict = classify(sentence);
    if (!verdict) return [];
    const named = flightNumbersIn(sentence);
    // Inside a list of conditions only a sentence naming a flight can be news about one.
    if (list === 'item' && !named.length) return [];
    const { status, wholeBooking } = verdict;
    const certain = verdict.certain && (!list || !!verdict.subject);
    const date = dateAfterOn(sentence);
    if (verdict.subject === undefined)
      return [{ status, certain, wholeBooking, flights: named, date }];
    // An explicit statement is about its own subject only. Any other flight in the sentence
    // (often the replacement) is merely mentioned, which is worth a look but changes nothing.
    const about = verdict.subject ? [verdict.subject] : [];
    const others = named.filter((n) => n !== verdict.subject);
    const stated: StatusNotice = { status, certain, wholeBooking, flights: about, date };
    if (!others.length) return [stated];
    return [
      stated,
      { status: 'changed', certain: false, wholeBooking: false, flights: others, date: null },
    ];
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

export interface FlightStatusReading {
  status: NoticeStatus;
  doubt: NoticeStatus | null;
  /** The statement named this flight, rather than reaching it by being listed in the email. */
  named: boolean;
  /** Which flight the statement means is open, so the rest of the booking needs a look too. */
  unsettled: boolean;
}

/** The status plainly asserted for a flight, and any status only hinted at. */
export function statusFor(flight: string | null, notices: StatusNotice[]): FlightStatusReading {
  const relevant = notices.filter(
    (n) => !n.flights.length || (flight && n.flights.includes(flight)),
  );
  const find = (certain: boolean) =>
    PRECEDENCE.find((s) => relevant.some((n) => n.status === s && n.certain === certain));
  const status = find(true) ?? 'confirmed';
  const named = relevant.some(
    (n) => n.certain && n.status === status && !!flight && n.flights.includes(flight),
  );
  // "Cancelled" beside rebooking wording: a listed flight is as likely the replacement.
  if (status === 'cancelled' && !named && notices.some((n) => n.status === 'changed')) {
    const changed = relevant.some((n) => n.certain && n.status === 'changed');
    return {
      status: changed ? 'changed' : 'confirmed',
      doubt: 'cancelled',
      named: false,
      unsettled: true,
    };
  }
  const doubt = find(false);
  return { status, doubt: doubt && doubt !== status ? doubt : null, named, unsettled: false };
}

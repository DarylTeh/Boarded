import type { FlightTime } from '../shared/contracts';
import { MONTH, monthNumber } from './months';

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid && year >= 1950 && year <= 2100 ? date.toISOString().slice(0, 10) : null;
}

/** Shifts a local date by whole days. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * A date written without its year belongs to the first year that does not put it before the mail
 * was received (a few days of slack cover mail sent just after the flight).
 */
function withYear(month: number, day: number, reference: string): string | null {
  const year = Number(reference.slice(0, 4));
  const earliest = addDays(reference, -3);
  for (const candidate of [year, year + 1]) {
    const date = isoDate(candidate, month, day);
    if (date && date >= earliest) return date;
  }
  return null;
}

/** "26" is 2026. Only years near the mail's own date are believed. */
function shortYear(text: string, reference: string | null): number | null {
  const year = 2000 + Number(text);
  if (!reference) return year >= 2020 && year <= 2039 ? year : null;
  const anchor = Number(reference.slice(0, 4));
  return year >= anchor - 1 && year <= anchor + 2 ? year : null;
}

/** What the rest of the mail says about how its dates are written. */
export interface DateContext {
  /** The local date the mail was received: gives a year to dates written without one. */
  reference: string | null;
  /** Day or month first in slashed dates, when another date in the mail settles it. */
  slash: 'dmy' | 'mdy' | null;
}

const NO_CONTEXT: DateContext = { reference: null, slash: null };

const SLASHED = /(?<![\d/])(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g;

/** "28/01/2026" elsewhere in a mail shows that its "05/03/2026" is the fifth of March. */
export function slashOrder(text: string): DateContext['slash'] {
  let dayFirst = false;
  let monthFirst = false;
  for (const [, a, b] of text.matchAll(SLASHED)) {
    if (Number(a) > 12) dayFirst = true;
    if (Number(b) > 12) monthFirst = true;
  }
  return dayFirst === monthFirst ? null : dayFirst ? 'dmy' : 'mdy';
}

interface DateRule {
  pattern: RegExp;
  /** Receives the three captured groups in order, and the date the mail was received if known. */
  read: (a: string, b: string, c: string, context: DateContext) => string | null;
  /** Rules that need the mail's date are skipped when it is not known. */
  needsReference?: boolean;
  /** A match this rule cannot read is a date nobody can read, so no other rule may claim it. */
  final?: boolean;
}

/** Letters, so that a word boundary is not fooled by accented month names. */
const L = 'A-Za-zÀ-ÿ';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const NOT_A_YEAR = '(?![\\d:.]|\\s*(?:kg|hrs?|hours?|mins?|[ap]\\.?m\\b|h\\b))';

const RULES: DateRule[] = [
  { pattern: /\b(\d{4})-(\d{2})-(\d{2})(?!\d)/, read: (y, m, d) => isoDate(+y, +m, +d) },
  {
    pattern: /(?<!\d)(\d{4})[/.](\d{1,2})[/.](\d{1,2})(?!\d)/,
    read: (y, m, d) => isoDate(+y, +m, +d),
  },
  {
    pattern: /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/,
    read: (y, m, d) => isoDate(+y, +m, +d),
  },
  {
    pattern: new RegExp(
      `(?<![\\d${L}])${DAY}[\\s.-]*${MONTH}(?![${L}])\\.?,?[\\s-]*(\\d{4})\\b`,
      'i',
    ),
    read: (d, m, y) => isoDate(+y, monthNumber(m), +d),
  },
  {
    pattern: new RegExp(`(?<![${L}])${MONTH}(?![${L}])\\.?\\s+${DAY},?\\s+(\\d{4})\\b`, 'i'),
    read: (m, d, y) => isoDate(+y, monthNumber(m), +d),
  },
  {
    // Dots are the continental form, always day first.
    pattern: /(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{4})\b/,
    read: (d, m, y) => isoDate(+y, +m, +d),
  },
  {
    // With slashes the day/month order is only accepted when one reading is possible.
    final: true,
    pattern: /(?<![\d/])(\d{1,2})\/(\d{1,2})\/(\d{4})\b/,
    read: (first, second, y, { slash }) => {
      const [a, b, year] = [+first, +second, +y];
      if (slash) return slash === 'dmy' ? isoDate(year, b, a) : isoDate(year, a, b);
      if (a > 12) return isoDate(year, b, a);
      if (b > 12 || a === b) return isoDate(year, a, b);
      return null;
    },
  },
  {
    // "18 Apr 26" and "07MAR26".
    pattern: new RegExp(
      `(?<![\\d${L}])${DAY}[\\s.-]*${MONTH}(?![${L}])\\.?,?[\\s-]*(\\d{2})${NOT_A_YEAR}`,
      'i',
    ),
    read: (d, m, y, { reference }) => {
      const year = shortYear(y, reference);
      return year === null ? null : isoDate(year, monthNumber(m), +d);
    },
  },
  {
    // "14 Mar" and "21JUN": the year comes from when the mail was sent.
    needsReference: true,
    pattern: new RegExp(`(?<![\\d${L}])${DAY}[\\s.-]*${MONTH}(?![${L}])`, 'i'),
    read: (d, m, _, { reference }) => (reference ? withYear(monthNumber(m), +d, reference) : null),
  },
  {
    // "May 11" and "Nov 7".
    needsReference: true,
    pattern: new RegExp(`(?<![${L}])${MONTH}(?![${L}])\\.?\\s+${DAY}(?![\\d:])`, 'i'),
    read: (m, d, _, { reference }) => (reference ? withYear(monthNumber(m), +d, reference) : null),
  },
];

export interface FoundDate {
  date: string | null;
  matched: string;
  index: number;
}

/**
 * The first date in the text. Forms without a year are only read when `reference`, the local date
 * the mail was received, is given.
 */
export function findDate(
  text: string,
  given: string | DateContext | null = null,
): FoundDate | null {
  const context =
    typeof given === 'string' ? { reference: given, slash: null } : (given ?? NO_CONTEXT);
  const { reference } = context;
  let best: FoundDate | null = null;
  for (const { pattern, read, needsReference, final } of RULES) {
    if (needsReference && !reference) continue;
    const match = pattern.exec(text);
    // Fuller forms come first in the list, so a later rule only wins by starting earlier.
    if (!match || (best && match.index >= best.index)) continue;
    const [matched, a = '', b = '', c = ''] = match;
    const date = read(a, b, c, context);
    // "14NOV 1225" is not the year 1225: a failed reading leaves the text to the later rules.
    if (date === null && !final) continue;
    best = { date, matched, index: match.index };
  }
  return best;
}

/** Every readable date in the text, in order. */
export function findDates(text: string, reference: string | DateContext | null): FoundDate[] {
  const found: FoundDate[] = [];
  let offset = 0;
  for (;;) {
    const next = findDate(text.slice(offset), reference);
    if (!next) return found;
    if (next.date) found.push({ ...next, index: next.index + offset });
    offset += next.index + next.matched.length;
  }
}

const TIME =
  /(?<![\d:+-])([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?(?:\s*([ap])\.?m\.?(?![a-z]))?/i;
const MILITARY = /(?<!\d)([01]\d|2[0-3])([0-5]\d)\s*(?:hrs?|hours|H)\b/;
const ZONE =
  /^[\s,(]*((?:UTC|GMT)(?:\s*[+-]\d{1,2}(?::?\d{2})?)?|[+-]\d{2}:?\d{2}|Z(?![a-z])|[A-Z]{2,4}T(?![a-z])|[Ll]ocal(?: [Tt]ime)?)/;

export interface FoundTime {
  time: string;
  zone: string | null;
  matched: string;
  index: number;
}

export function findTime(text: string): FoundTime | null {
  const clock = TIME.exec(text);
  const military = MILITARY.exec(text);
  const first = clock && military && military.index < clock.index ? military : clock;
  const match = first ?? military;
  if (!match) return null;
  let hour = Number(match[1]);
  const half = match[3]?.toLowerCase();
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === 'p' ? 12 : 0);
  }
  const rest = text.slice(match.index + match[0].length);
  return {
    time: `${String(hour).padStart(2, '0')}:${match[2]}`,
    zone: ZONE.exec(rest)?.[1] ?? null,
    matched: match[0],
    index: match.index,
  };
}

/** Every clock time in the text, in order. */
export function findTimes(text: string): FoundTime[] {
  const found: FoundTime[] = [];
  let offset = 0;
  for (;;) {
    const next = findTime(text.slice(offset));
    if (!next) return found;
    found.push({ ...next, index: next.index + offset });
    offset += next.index + next.matched.length;
  }
}

/** Keeps the written text; utc and timeZone are derived later from the airport zone. */
export function parseFlightTime(raw: string): FlightTime | null {
  const originalText = raw.trim().slice(0, 120);
  if (!originalText) return null;
  const date = findDate(originalText);
  const time = findTime(date ? originalText.replace(date.matched, ' ') : originalText);
  const localDate = date?.date ?? null;
  if (!date && !time) return null;
  return {
    originalText,
    localDate,
    localTime: time?.time ?? null,
    timeZoneText: time?.zone ?? null,
    timeZone: null,
    utc: null,
    confidence: localDate && time ? 'high' : localDate ? 'medium' : 'low',
  };
}

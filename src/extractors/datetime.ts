import type { FlightTime } from '../shared/contracts';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const monthNumber = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid && year >= 1950 && year <= 2100 ? date.toISOString().slice(0, 10) : null;
}

interface DateRule {
  pattern: RegExp;
  /** Receives the captured groups, in order. */
  read: (a: string, b: string, c: string) => string | null;
}

const RULES: DateRule[] = [
  { pattern: /\b(\d{4})-(\d{2})-(\d{2})(?!\d)/, read: (y, m, d) => isoDate(+y, +m, +d) },
  {
    pattern: new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*${MONTH}\\.?,?[\\s-]*(\\d{4})\\b`,
      'i',
    ),
    read: (d, m, y) => isoDate(+y, monthNumber(m), +d),
  },
  {
    pattern: new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i'),
    read: (m, d, y) => isoDate(+y, monthNumber(m), +d),
  },
  {
    // Numeric day/month order is only accepted when one reading is possible.
    pattern: /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/,
    read: (first, second, y) => {
      const [a, b, year] = [+first, +second, +y];
      if (a > 12) return isoDate(year, b, a);
      if (b > 12 || a === b) return isoDate(year, a, b);
      return null;
    },
  },
];

export function findDate(text: string): { date: string | null; matched: string } | null {
  for (const { pattern, read } of RULES) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [matched, a = '', b = '', c = ''] = match;
    return { date: read(a, b, c), matched };
  }
  return null;
}

const TIME =
  /(?<![\d:+-])([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?(?:\s*([ap])\.?m\.?(?![a-z]))?/i;
const MILITARY = /(?<!\d)([01]\d|2[0-3])([0-5]\d)\s*(?:hrs|hours|H)\b/;
const ZONE =
  /^[\s,(]*((?:UTC|GMT)(?:\s*[+-]\d{1,2}(?::?\d{2})?)?|[+-]\d{2}:?\d{2}|Z(?![a-z])|[A-Z]{2,4}T(?![a-z])|[Ll]ocal(?: [Tt]ime)?)/;

export function findTime(
  text: string,
): { time: string; zone: string | null; matched: string } | null {
  const match = TIME.exec(text) ?? MILITARY.exec(text);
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
  };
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

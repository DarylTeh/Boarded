import { isBareAirport } from './places';

const FLIGHT =
  /(?<![A-Za-z0-9])([A-Z][A-Z0-9]|[0-9][A-Z])[ \u00a0-]?(\d{1,4}[A-Z]?)(?![A-Za-z0-9]|:\d)/;
const CONTEXT_FLIGHT = new RegExp(`\\b[Ff]light(?:\\s+number)?\\s+${FLIGHT.source}`);

/** Gate, terminal, seat and similar codes look like flight numbers and never are. */
const LOCATION =
  /\b(terminal|gate|seat|row|belt|carousel|counter|zone|door|desk|stand|pier|concourse|check-?in)s?(\s*(no\.?|number|:|#))?\s*[A-Z]{0,2}\d{1,3}[A-Z]?(\s*([,/&-]|and)\s*[A-Z]?\d{1,3}[A-Z]?)*(?![A-Za-z0-9])/gi;

/** Aircraft types, and short words that happen to precede a number. */
const NOT_A_FLIGHT =
  /^((AT|BY|IN|ON|TO|OF|IS|AS|UP|NO|OR|AM|PM)\d+|A[23]\d{2}|B7\d{2}|E1[79]\d|Q400)$/;

/** More digit groups straight after: a membership or ticket number, not a flight. */
/** "EK 612 884" is a membership number; "SG 18.60" is an amount. */
const LONGER_NUMBER = /^(\s\d{3}|[.,-]\d)/;
/** The second half of a British postcode: "UB7 0GB". */
const POSTCODE_TAIL = /^\s\d[A-Z]{2}\b/;
/** "SG 18 Feb": a country code and a day of the month. */
const MONTH_NEXT = /^\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** "3H35M" is a duration. */
const DURATION = /^\d{1,2}H\s?\d{1,2}M?$/i;

const withoutLocations = (value: string) => value.replace(LOCATION, ' ');
/** "BA0012" and "BA12" are one flight, so padding zeros are dropped. */
const joined = (match: RegExpExecArray | RegExpMatchArray) =>
  `${match[1]}${(match[2] ?? '').replace(/^0+(?=\d)/, '')}`;

/** "SQ 638" and "SQ-638" become "SQ638". */
export function parseFlightNumber(value: string): string | null {
  const match = FLIGHT.exec(withoutLocations(value).toUpperCase());
  return match ? joined(match) : null;
}

/** A flight number in running text, only when introduced by the word "flight". */
export function proseFlightNumber(line: string): string | null {
  const match = CONTEXT_FLIGHT.exec(withoutLocations(line));
  return match ? joined(match) : null;
}

/** Every flight number in a sentence, leaving out tokens more likely to be something else. */
export function flightNumbersIn(line: string): string[] {
  const text = withoutLocations(line);
  return [...text.matchAll(new RegExp(FLIGHT.source, 'g'))]
    .filter((m) => {
      if (NOT_A_FLIGHT.test(`${m[1]}${m[2]}`) || /^0+[A-Z]?$/.test(m[2] ?? '')) return false;
      const after = text.slice(m.index + m[0].length);
      if (LONGER_NUMBER.test(after) || POSTCODE_TAIL.test(after)) return false;
      if (MONTH_NEXT.test(after) || DURATION.test(m[0].replace(/\s/g, ''))) return false;
      // "D40" or "B22" is a gate or seat unless the sentence calls it a flight.
      const short = /^[A-Z]\d{2,3}$/.test(m[0]);
      return !short || /\bflight\s*$/i.test(text.slice(0, m.index));
    })
    .map(joined);
}

/** A code in brackets, or a bare code leading the value. City names alone resolve to nothing. */
export function parseAirport(value: string): string | null {
  const bracketed = /[([]\s*([A-Z]{3})\b[^)\]]*[)\]]/.exec(value);
  if (bracketed?.[1]) return bracketed[1];
  const bare = /^\s*([A-Z]{3})(?=$|\s*[-,/]|\s+[A-Z][a-z])/.exec(value);
  return bare?.[1] ?? null;
}

const ROUTE =
  /(?:\(([A-Z]{3})\)|\b([A-Z]{3})\b)[^()\n]{0,30}?(?:->|=>|→|✈|–|—|\s-\s|\bto\b)[^()\n]{0,30}?(?:\(([A-Z]{3})\)|\b([A-Z]{3})\b)/;

export function parseRoute(line: string): { from: string; to: string } | null {
  const match = ROUTE.exec(line);
  const from = match?.[1] ?? match?.[2];
  const to = match?.[3] ?? match?.[4];
  if (!from || !to || from === to) return null;
  // Without brackets, "SGD" and "THE" are words, not airports.
  const unbracketed = [match?.[2], match?.[4]].filter((code) => code !== undefined);
  return unbracketed.every(isBareAirport) ? { from, to } : null;
}

const REFERENCE =
  /\b(?:booking|reservation|confirmation|record locator|PNR)(?:\s+(?:reference|ref\.?|code|number|no\.?|locator))?\s*(?:[:#]|\bis\b)?\s*([A-Z0-9][A-Z0-9-]{4,13})\b/gi;

/** Words that introduce a booking code, in the forms airlines and agents use. */
const REFERENCE_LABEL =
  /(?:\bairline\s+)?\b(?:booking|reservation|confirmation|record locator|PNR|reference)\b(?:[ \t]+(?:reference|ref\b\.?|code|number|no\b\.?|locator|id\b))?|kode booking|予約番号/gi;
const AIRLINE_LABEL = /airline|pnr|record locator/i;
/** A locator: five to eight capitals and digits standing alone. */
const LOCATOR = /(?<![A-Za-z0-9-])[A-Z0-9]{5,8}(?![A-Za-z0-9-])/g;
const NOT_A_LOCATOR = new Set(
  'STATUS NUMBER TICKET FLIGHT PLEASE RETURN DEPART ARRIVE ONLINE MANAGE BOOKED CHANGE CANCEL REFUND TRAVEL ISSUED'.split(
    ' ',
  ),
);
const REACH = 60;

/** The first locator within reach of a label, at most one line further down. */
function locatorAfter(text: string, from: number): string | null {
  const [first = '', second = ''] = text.slice(from, from + REACH).split('\n');
  const candidates = `${first}\n${second}`.match(LOCATOR) ?? [];
  const mixed = candidates.find((code) => /\d/.test(code) && /[A-Z]/.test(code));
  return mixed ?? candidates.find((c) => /^[A-Z]{6}$/.test(c) && !NOT_A_LOCATOR.has(c)) ?? null;
}

export function parseBookingReference(text: string): string | null {
  let fallback: string | null = null;
  for (const label of text.matchAll(REFERENCE_LABEL)) {
    const code = locatorAfter(text, label.index + label[0].length);
    if (!code) continue;
    // An agent's own order number comes first; the airline's code is the one that matters.
    if (AIRLINE_LABEL.test(label[0])) return code;
    fallback ??= code;
  }
  if (fallback) return fallback;
  for (const match of text.matchAll(REFERENCE)) {
    const code = match[1] ?? '';
    // All capitals with a digit, or a six-letter locator: ordinary words are rejected.
    if (code === code.toUpperCase() && (/\d/.test(code) || /^[A-Z]{6}$/.test(code))) return code;
  }
  return null;
}

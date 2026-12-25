const FLIGHT =
  /(?<![A-Za-z0-9])([A-Z][A-Z0-9]|[0-9][A-Z])[ \u00a0-]?(\d{1,4}[A-Z]?)(?![A-Za-z0-9:])/;
const CONTEXT_FLIGHT = new RegExp(`\\b[Ff]light(?:\\s+number)?\\s+${FLIGHT.source}`);

/** Gate, terminal, seat and similar codes look like flight numbers and never are. */
const LOCATION =
  /\b(terminal|gate|seat|row|belt|carousel|counter|zone|door|desk|stand|pier|concourse|check-?in)s?(\s*(no\.?|number|:|#))?\s*[A-Z]{0,2}\d{1,3}[A-Z]?(\s*([,/&-]|and)\s*[A-Z]?\d{1,3}[A-Z]?)*(?![A-Za-z0-9])/gi;

/** Aircraft types, and short words that happen to precede a number. */
const NOT_A_FLIGHT = /^((AT|BY|IN|ON|TO|OF|IS|AS|UP|NO|OR|AM|PM)\d+|A3[1-8]0|B7[0-9]7)$/;

const withoutLocations = (value: string) => value.replace(LOCATION, ' ');
const joined = (match: RegExpExecArray | RegExpMatchArray) => `${match[1]}${match[2]}`;

/** "SQ 638" and "SQ-638" become "SQ638". Leading zeros are kept. */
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
      if (NOT_A_FLIGHT.test(joined(m)) || /^0+[A-Z]?$/.test(m[2] ?? '')) return false;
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
  return !from || !to || from === to ? null : { from, to };
}

const REFERENCE =
  /\b(?:booking|reservation|confirmation|record locator|PNR)(?:\s+(?:reference|ref\.?|code|number|no\.?|locator))?\s*(?:[:#]|\bis\b)?\s*([A-Z0-9][A-Z0-9-]{4,13})\b/gi;

export function parseBookingReference(text: string): string | null {
  for (const match of text.matchAll(REFERENCE)) {
    const code = match[1] ?? '';
    // All capitals with a digit, or a six-letter locator: ordinary words are rejected.
    if (code === code.toUpperCase() && (/\d/.test(code) || /^[A-Z]{6}$/.test(code))) return code;
  }
  return null;
}

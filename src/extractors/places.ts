import airportData from '../../data/airports/airports.json';

interface Place {
  iata: string;
  name: string;
  city: string;
}

const PLACES = airportData as Place[];
const CODES = new Set(PLACES.map((place) => place.iata));

/** Lower case, unaccented, letters only. */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim();

const BY_CITY = new Map<string, Place[]>();
for (const place of PLACES) {
  const city = plain(place.city);
  if (city) BY_CITY.set(city, [...(BY_CITY.get(city) ?? []), place]);
}

/** Three capitals that are airport codes but far more often mean something else in an email. */
const NOT_BARE = new Set(
  (
    'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC MON TUE WED THU FRI SAT SUN ' +
    'SGD USD EUR GBP AUD MYR THB IDR JPY HKD CNY INR NZD CAD CHF KRW PHP VND TWD AED QAR ' +
    'THE AND FOR YOU ALL NEW ONE PER END BAG OFF DAY NOT ANY OUT VIA NON TAX FEE PAX ADT CHD ' +
    'INF DEP ARR NVB NVA ECO PNR PDF ETA GMT UTC NUC ROE EXP VAT GST APD PSC TKT REF STD ETD STA'
  ).split(' '),
);

const CALENDAR = new Set(
  'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC MON TUE WED THU FRI SAT SUN'.split(' '),
);

/** "(SAT)" after a date is Saturday, not San Antonio. */
const known = (code: string | undefined): code is string =>
  !!code && CODES.has(code) && !CALENDAR.has(code);
const bare = (code: string | undefined): code is string => known(code) && !NOT_BARE.has(code);

/** True for a code that can stand without brackets and still be read as an airport. */
export const isBareAirport = (code: string): boolean => bare(code);

/** "(SIN)" and "(SIN/Changi)". */
const BRACKETED = /[(（]\s*([A-Z]{3})\s*[)）/]/g;
const PAIR = /(?<![A-Za-z])([A-Z]{3})\s*(?:-|–|—|→|✈|>|\bto\b)\s*([A-Z]{3})(?![A-Za-z])/;
const LEADING = /^([A-Z]{3})(?=$|\s+\d|\s*[·•|:–-]|\s+[A-Z][a-z])/;
/** A ticket printed in capitals: "SINGAPORE SIN  TG 404". */
const AFTER_CITY = /^[A-Z][A-Z .'/-]{2,30}?\s([A-Z]{3})(?=\s|$)/;

/** "Palma, Mallorca · PMI": the code closes the line after a separator. */
const TRAILING = /[·•|]\s*([A-Z]{3})$/;
/** "19:05 MIA". */
const AFTER_TIME = /^\d{1,2}[:.]\d{2}(?:\s?[ap]m)?\s+([A-Z]{3})(?=\s|$)/i;

/** Airport codes written on a line, in order. Only codes of real airports are returned. */
export function airportCodesIn(line: string): string[] {
  const bracketed = [...line.matchAll(BRACKETED)].map((m) => m[1]).filter(known);
  if (bracketed.length) return bracketed;
  const pair = PAIR.exec(line);
  if (pair && bare(pair[1]) && bare(pair[2])) return [pair[1], pair[2]];
  const single =
    LEADING.exec(line)?.[1] ??
    AFTER_CITY.exec(line)?.[1] ??
    TRAILING.exec(line.trim())?.[1] ??
    AFTER_TIME.exec(line.trim())?.[1];
  return bare(single) ? [single] : [];
}

const LABEL = /^\s*(from|to|depart(s|ing|ure)?|arriv(e|es|ing|al))\b\s*:?\s*/i;
const GENERIC = new Set(['international', 'airport', 'terminal', 'intl', 'domestic', 'city']);
const MAX_WORDS = 7;

function cityAt(words: string[], from: number): { places: Place[]; used: number } | null {
  for (let length = Math.min(3, words.length - from); length >= 1; length--) {
    const places = BY_CITY.get(words.slice(from, from + length).join(' '));
    if (places) return { places, used: length };
  }
  return null;
}

/** "Ninoy Aquino Intl": two words in a row that only one airport's name contains. */
function byAirportName(words: string[]): string | null {
  for (let i = 0; i + 1 < words.length; i++) {
    const [first = '', second = ''] = words.slice(i, i + 2);
    if (first.length < 4 || second.length < 4 || GENERIC.has(first) || GENERIC.has(second))
      continue;
    const matches = PLACES.filter((place) => plain(place.name).includes(`${first} ${second}`));
    if (matches.length === 1) return matches[0]?.iata ?? null;
  }
  return null;
}

/**
 * The airport a line names without giving its code, such as "Heathrow (London)" or "SEATTLE".
 * The line must open with a city, or carry one in brackets, and the rest of the line has to leave
 * exactly one of that city's airports standing. Anything less certain resolves to nothing.
 */
export function airportNamed(line: string): string | null {
  // A printed ticket keeps the place in its first column.
  const text =
    line
      .trim()
      .replace(LABEL, '')
      .trim()
      .split(/\s{2,}|\t/)[0] ?? '';
  const words = plain(text).split(' ').filter(Boolean);
  if (!words.length || words.length > MAX_WORDS) return null;
  let found = cityAt(words, 0);
  let cityWords = found ? words.slice(0, found.used) : [];
  if (!found) {
    for (const [, inside = ''] of text.matchAll(/\(([^)]+)\)/g)) {
      const places = BY_CITY.get(plain(inside));
      if (!places) continue;
      found = { places, used: 0 };
      cityWords = plain(inside).split(' ');
      break;
    }
  }
  if (!found) return byAirportName(words);
  const { places } = found;
  if (places.length === 1) return places[0]?.iata ?? null;
  const hints = words.filter((w) => w.length >= 4 && !GENERIC.has(w) && !cityWords.includes(w));
  const hinted = places.filter((p) => hints.some((hint) => plain(p.name).includes(hint)));
  if (hinted.length === 1) return hinted[0]?.iata ?? null;
  // "SEATTLE" is Seattle-Tacoma, not the county airfield that merely serves the city.
  const city = cityWords.join(' ');
  const namesake = (hinted.length ? hinted : places).filter((p) => plain(p.name).includes(city));
  return namesake.length === 1 ? (namesake[0]?.iata ?? null) : null;
}

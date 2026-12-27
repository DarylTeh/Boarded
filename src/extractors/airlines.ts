/** Airlines that some senders name in full instead of giving the two-letter code. */
const CODES: Record<string, string> = {
  'american airlines': 'AA',
  american: 'AA',
  delta: 'DL',
  'delta air lines': 'DL',
  united: 'UA',
  'united airlines': 'UA',
  'alaska airlines': 'AS',
  alaska: 'AS',
  jetblue: 'B6',
  southwest: 'WN',
  'southwest airlines': 'WN',
  indigo: '6E',
  finnair: 'AY',
  'air canada rouge': 'AC',
  'air canada': 'AC',
  'british airways': 'BA',
  lufthansa: 'LH',
  'air france': 'AF',
  klm: 'KL',
  'singapore airlines': 'SQ',
  scoot: 'TR',
  qantas: 'QF',
  jetstar: 'JQ',
  emirates: 'EK',
  'qatar airways': 'QR',
  etihad: 'EY',
  'cathay pacific': 'CX',
  ana: 'NH',
  'all nippon airways': 'NH',
  'japan airlines': 'JL',
  'thai airways': 'TG',
  'malaysia airlines': 'MH',
  airasia: 'AK',
  'garuda indonesia': 'GA',
  'turkish airlines': 'TK',
  'vietnam airlines': 'VN',
  'vietjet air': 'VJ',
  'korean air': 'KE',
  'asiana airlines': 'OZ',
  'eva air': 'BR',
  'china airlines': 'CI',
  'air india': 'AI',
  ryanair: 'FR',
  easyjet: 'U2',
  'philippine airlines': 'PR',
  'cebu pacific': '5J',
  'air new zealand': 'NZ',
  'virgin atlantic': 'VS',
  iberia: 'IB',
  swiss: 'LX',
};

/** Every airline name above as one alternation, longest first. */
export const AIRLINE_NAMES = Object.keys(CODES)
  .sort((a, b) => b.length - a.length)
  .join('|');

/** The name opens the line or a "·"-separated part of it, then the number: "American Airlines 1". */
const NAMED = new RegExp(
  `(?:^|[·•|:]\\s*)(?:flight\\s+)?(${AIRLINE_NAMES})\\s+(?:flight\\s+)?0*(\\d{1,4})(?![A-Za-z\\d:.,/-]|\\s*(?:kg|hrs?|%|miles|points|\\d))`,
  'i',
);

/** Airlines that print their three-letter operating code where others print two letters. */
const THREE_LETTER: Record<string, string> = { EZY: 'U2', EJU: 'U2', EZS: 'U2' };
const OPERATING = /(?<![A-Za-z0-9])(EZY|EJU|EZS)\s?0*(\d{1,4})(?![A-Za-z0-9])/;

/** A flight number given by airline name or operating code, in its two-letter form. */
export function namedFlight(line: string): string | null {
  const named = NAMED.exec(line);
  const code = named ? CODES[(named[1] ?? '').toLowerCase()] : null;
  if (named && code) return `${code}${named[2]}`;
  const operating = OPERATING.exec(line);
  const mapped = operating ? THREE_LETTER[operating[1] ?? ''] : null;
  return operating && mapped ? `${mapped}${operating[2]}` : null;
}

/** Airlines whose own mail gives a flight as a bare number: "Flight 423", "# 2231". */
const SENDER_CODES: Record<string, string> = {
  'jetblue.com': 'B6',
  'southwest.com': 'WN',
  'alaskaair.com': 'AS',
  'united.com': 'UA',
  'delta.com': 'DL',
  'aa.com': 'AA',
  'aircanada.com': 'AC',
  'aircanada.ca': 'AC',
};
const BARE_NUMBER = /^(?:(?:flight|flt)\s*(?:no\.?|number)?\s*:?\s*#?|#)\s*0*(\d{1,4})$/i;

/** The carrier code of an airline writing about its own flights, or null for anyone else. */
export function carrierOfSender(address: string): string | null {
  const domain = /@([a-z0-9.-]+)/i.exec(address)?.[1]?.toLowerCase() ?? '';
  const known = Object.keys(SENDER_CODES).find((d) => domain === d || domain.endsWith(`.${d}`));
  return known ? (SENDER_CODES[known] ?? null) : null;
}

/** A line that is nothing but a flight number, completed with the sender's own code. */
export function bareFlight(line: string, carrier: string | null): string | null {
  const number = carrier ? BARE_NUMBER.exec(line.trim())?.[1] : null;
  return carrier && number ? `${carrier}${number}` : null;
}

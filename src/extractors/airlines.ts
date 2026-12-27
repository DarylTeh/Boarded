/** Airlines that some senders name in full instead of giving the two-letter code. */
const CODES: Record<string, string> = {
  'american airlines': 'AA',
  american: 'AA',
  delta: 'DL',
  'delta air lines': 'DL',
  united: 'UA',
  'united airlines': 'UA',
  'alaska airlines': 'AS',
  jetblue: 'B6',
  southwest: 'WN',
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
  `(?:^|[·•|]\\s*)(?:flight\\s+)?(${AIRLINE_NAMES})\\s+(?:flight\\s+)?0*(\\d{1,4})(?![\\d:.,/-]|\\s*(?:kg|hrs?|%|miles|points|\\d))`,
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

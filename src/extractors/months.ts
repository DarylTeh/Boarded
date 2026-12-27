/**
 * Month names as airlines write them: English, Indonesian and Malay, German, French and Spanish.
 * Each entry is the month number and the spellings that name it.
 */
const SPELLINGS: [number, string][] = [
  [1, 'january|januari|januar|janvier|janv|jan|enero|ene'],
  [2, 'february|februari|februar|février|fevrier|févr|fevr|feb|febrero'],
  [3, 'march|maret|märz|maerz|mars|marzo|mar|mrz'],
  [4, 'april|avril|abril|apr|avr|abr'],
  [5, 'mayo|may|mei|mai'],
  [6, 'june|juni|juin|junio|jun'],
  [7, 'july|juli|juillet|juil|julio|jul'],
  [8, 'august|agustus|août|aout|agosto|aug|agu|agt|ags'],
  [9, 'september|septembre|septiembre|sept|sep'],
  [10, 'october|oktober|octobre|octubre|oct|okt'],
  [11, 'november|novembre|noviembre|nov'],
  [12, 'december|desember|dezember|décembre|decembre|diciembre|dec|des|dez|déc|dic'],
];

const byLength = (a: string, b: string) => b.length - a.length;

/** One capturing group matching any month name; longer spellings are tried first. */
export const MONTH = `(${SPELLINGS.flatMap(([, names]) => names.split('|'))
  .sort(byLength)
  .join('|')})`;

const NUMBERS = new Map(
  SPELLINGS.flatMap(([number, names]) => names.split('|').map((name) => [name, number] as const)),
);

export const monthNumber = (name: string): number => NUMBERS.get(name.toLowerCase()) ?? 0;

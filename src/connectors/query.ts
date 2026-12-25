/** The targeted search vocabulary shared by the Gmail and IMAP providers. */
export const AIRLINE_DOMAINS = [
  'singaporeair.com',
  'flyscoot.com',
  'cathaypacific.com',
  'qantas.com.au',
  'thaiairways.com',
  'emirates.com',
  'garuda-indonesia.com',
  'malaysiaairlines.com',
  'airasia.com',
  'jetstar.com',
  'jal.com',
  'ana.co.jp',
  'qatarairways.com',
  'britishairways.com',
  'lufthansa.com',
  'klm.com',
  'airfrance.fr',
  'united.com',
  'delta.com',
  'aa.com',
  'ryanair.com',
  'easyjet.com',
] as const;

/** Booking sites that also sell other things; their mail must still match a phrase below. */
export const AGENCY_DOMAINS = ['booking.com', 'skyscanner.net', 'trip.com', 'expedia.com'] as const;

/** Searched in the whole message. */
export const PHRASES = [
  'e-ticket',
  'eticket',
  'boarding pass',
  'itinerary',
  'booking reference',
  'PNR',
  'schedule change',
  'booking confirmation',
  'flight confirmation',
] as const;

/** Too common in message bodies, so searched in subjects only. */
export const SUBJECT_WORDS = ['cancelled', 'canceled', 'delayed', 'rebooked'] as const;

const quote = (value: string) => `"${value}"`;

export function buildGmailQuery(afterEpochSeconds: number | null): string {
  const any = [
    ...AIRLINE_DOMAINS.map((d) => `from:${d}`),
    ...PHRASES.map(quote),
    ...SUBJECT_WORDS.map((w) => `subject:${w}`),
  ].join(' OR ');
  return afterEpochSeconds === null ? `(${any})` : `(${any}) after:${afterEpochSeconds}`;
}

export function imapCriteria(): Record<string, string>[] {
  return [
    ...AIRLINE_DOMAINS.map((from) => ({ from })),
    ...PHRASES.map((body) => ({ body })),
    ...PHRASES.map((subject) => ({ subject })),
    ...SUBJECT_WORDS.map((subject) => ({ subject })),
  ];
}

/** Terms visible in the headers. A body-only match legitimately yields an empty list. */
export function matchedTerms(sender: string, subject: string): string[] {
  const from = sender.toLowerCase();
  const title = subject.toLowerCase();
  return [
    ...[...AIRLINE_DOMAINS, ...AGENCY_DOMAINS].filter((d) => from.includes(d)),
    ...[...PHRASES, ...SUBJECT_WORDS].filter((t) => title.includes(t.toLowerCase())),
  ];
}

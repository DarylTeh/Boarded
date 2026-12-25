/** Known airline and booking-agent sender domains. A match is evidence the mail concerns a booking. */
const DOMAINS: Record<string, string> = {
  'singaporeair.com': 'airline.sia',
  'flyscoot.com': 'airline.scoot',
  'cathaypacific.com': 'airline.cathay',
  'qantas.com': 'airline.qantas',
  'qantas.com.au': 'airline.qantas',
  'thaiairways.com': 'airline.thai',
  'garuda-indonesia.com': 'airline.garuda',
  'emirates.com': 'airline.emirates',
  'qatarairways.com': 'airline.qatar',
  'airasia.com': 'airline.airasia',
  'jetstar.com': 'airline.jetstar',
  'britishairways.com': 'airline.ba',
  'lufthansa.com': 'airline.lufthansa',
  'united.com': 'airline.united',
  'delta.com': 'airline.delta',
  'aa.com': 'airline.american',
  'booking.com': 'ota.booking',
  'skyscanner.net': 'ota.skyscanner',
  'expedia.com': 'ota.expedia',
  'trip.com': 'ota.trip',
  'agoda.com': 'ota.agoda',
  'kayak.com': 'ota.kayak',
};

export function senderRule(address: string): string | null {
  const domain = /@([a-z0-9.-]+)/i.exec(address)?.[1]?.toLowerCase();
  if (!domain) return null;
  const known = Object.keys(DOMAINS).find((d) => domain === d || domain.endsWith(`.${d}`));
  return (known && DOMAINS[known]) || null;
}

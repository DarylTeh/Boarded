import type { AirportDirectory, FlightLeg } from '../../shared/contracts';

export const UNDATED = 'Date unknown';

export type HistoryItem =
  | { kind: 'month'; key: string; month: string; count: number }
  | { kind: 'leg'; key: string; leg: FlightLeg };

/** The departure instant: utc when derived, else the local date and time read as if utc. */
function instant({ departureTime: time }: FlightLeg): number {
  if (time?.utc) return Date.parse(time.utc);
  return time?.localDate ? Date.parse(`${time.localDate}T${time.localTime ?? '00:00'}:00Z`) : 0;
}

const newestFirst = (a: FlightLeg, b: FlightLeg) =>
  instant(b) - instant(a) || `${b.sortKey}|${b.id}`.localeCompare(`${a.sortKey}|${a.id}`);

export function searchText(leg: FlightLeg, airports: AirportDirectory): string {
  const place = (code: string | null) => {
    const a = code ? airports.find(code) : null;
    return `${code ?? ''} ${a ? `${a.city} ${a.country}` : ''}`;
  };
  return [
    leg.flightNumber ?? '',
    place(leg.departureAirport),
    place(leg.arrivalAirport),
    leg.departureTime?.localDate ?? UNDATED,
    leg.status,
  ]
    .join(' ')
    .toLowerCase();
}

export function filterLegs(
  legs: readonly FlightLeg[],
  airports: AirportDirectory,
  query: string,
  reviewOnly: boolean,
): FlightLeg[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return legs.filter((leg) => {
    if (reviewOnly && !leg.needsReview) return false;
    if (!terms.length) return true;
    const text = searchText(leg, airports);
    return terms.every((t) => text.includes(t));
  });
}

/** Month headings newest first, one item per leg; undated legs come last. */
export function groupByMonth(legs: readonly FlightLeg[]): HistoryItem[] {
  const months = new Map<string, FlightLeg[]>();
  for (const leg of legs) {
    const month = leg.departureTime?.localDate?.slice(0, 7) ?? UNDATED;
    const bucket = months.get(month);
    if (bucket) bucket.push(leg);
    else months.set(month, [leg]);
  }
  // Months follow the local date shown on the row; instants only order flights within one.
  const rank = (month: string) => (month === UNDATED ? '' : month);
  return [...months]
    .sort(([a], [b]) => rank(b).localeCompare(rank(a)))
    .flatMap(([month, list]): HistoryItem[] => [
      { kind: 'month', key: `month-${month}`, month, count: list.length },
      ...list.sort(newestFirst).map((leg): HistoryItem => ({ kind: 'leg', key: leg.id, leg })),
    ]);
}

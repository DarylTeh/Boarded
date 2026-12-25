import type { AirportDirectory, FlightLeg } from '../../shared/contracts';

export const UNDATED = 'Date unknown';

export type HistoryItem =
  | { kind: 'month'; key: string; month: string; count: number }
  | { kind: 'leg'; key: string; leg: FlightLeg };

const chrono = (l: FlightLeg) =>
  `${l.departureTime?.localDate ?? ''}|${l.departureTime?.localTime ?? ''}|${l.sortKey}|${l.id}`;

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
  const sorted = [...legs].sort((a, b) => (chrono(a) < chrono(b) ? 1 : -1));
  for (const leg of sorted) {
    const month = leg.departureTime?.localDate?.slice(0, 7) ?? UNDATED;
    const bucket = months.get(month);
    if (bucket) bucket.push(leg);
    else months.set(month, [leg]);
  }
  return [...months].flatMap(([month, list]): HistoryItem[] => [
    { kind: 'month', key: `month-${month}`, month, count: list.length },
    ...list.map((leg): HistoryItem => ({ kind: 'leg', key: leg.id, leg })),
  ]);
}

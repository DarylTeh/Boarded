import type { AirportDirectory, FlightLeg, Trip } from '../shared/contracts';
import { greatCircleKm } from '../shared/utils/geo';
import { stableId } from '../shared/utils/ids';
import { isActiveLeg } from '../shared/utils/renderer-input';
import { compareLegs, compareText } from './normalize';

const HOUR = 3_600_000;
const MAX_LAYOVER = 24 * HOUR;

/** Time between landing and the next take-off, or null when the legs cannot connect. */
function layover(from: FlightLeg, to: FlightLeg): number | null {
  if (!from.arrivalAirport || from.arrivalAirport !== to.departureAirport) return null;
  const landed = from.arrivalTime?.utc;
  const leaves = to.departureTime?.utc;
  if (landed && leaves) {
    const gap = Date.parse(leaves) - Date.parse(landed);
    return gap >= 0 && gap <= MAX_LAYOVER ? gap : null;
  }
  const arrived = from.arrivalTime?.localDate ?? from.departureTime?.localDate;
  const departs = to.departureTime?.localDate;
  if (!arrived || !departs) return null;
  const gap = Date.parse(departs) - Date.parse(arrived);
  return gap >= 0 && gap <= MAX_LAYOVER ? gap : null;
}

/** Chains connecting flights; a superseded flight travels with whatever replaced it. */
function chains(legs: FlightLeg[]): FlightLeg[][] {
  const groups: FlightLeg[][] = [];
  const superseded = legs.filter((l) => l.status === 'superseded');
  for (const leg of legs.filter((l) => l.status !== 'superseded')) {
    let best: { group: FlightLeg[]; gap: number } | null = null;
    for (const group of groups) {
      const last = group.at(-1);
      const gap = last ? layover(last, leg) : null;
      if (gap !== null && (!best || gap < best.gap)) best = { group, gap };
    }
    if (best) best.group.push(leg);
    else groups.push([leg]);
  }
  const byId = new Map(legs.map((l) => [l.id, l]));
  for (const leg of superseded) {
    let next = leg;
    const seen = new Set<string>();
    while (next.replacedByLegId && !seen.has(next.id)) {
      seen.add(next.id);
      next = byId.get(next.replacedByLegId) ?? next;
    }
    const home = groups.find((g) => g.some((l) => l.id === next.id));
    if (home) home.push(leg);
    else groups.push([leg]);
  }
  return groups.map((g) => g.sort(compareLegs));
}

function toTrip(legs: FlightLeg[], airports: AirportDirectory): Trip {
  const flown = legs.filter(isActiveLeg);
  const path = flown.length ? flown : legs;
  // A chain always holds at least one leg.
  const first = path[0] as FlightLeg;
  const dates = path
    .flatMap((l) => [l.departureTime?.localDate, l.arrivalTime?.localDate])
    .filter((d): d is string => !!d)
    .sort(compareText);
  let totalDistanceKm = 0;
  let distanceIncomplete = false;
  for (const leg of flown) {
    const from = leg.departureAirport ? airports.find(leg.departureAirport) : null;
    const to = leg.arrivalAirport ? airports.find(leg.arrivalAirport) : null;
    if (from && to) totalDistanceKm += greatCircleKm(from, to);
    else distanceIncomplete = true;
  }
  return {
    id: stableId('trip', first.id),
    legIds: legs.map((l) => l.id),
    startDate: dates[0] ?? null,
    endDate: dates.at(-1) ?? null,
    origin: first.departureAirport,
    destination: (path.at(-1) ?? first).arrivalAirport,
    totalDistanceKm,
    distanceIncomplete,
    needsReview: legs.some((l) => l.needsReview),
  };
}

/** Assigns every leg a trip. Deleted legs keep a placeholder id and belong to no trip. */
export function groupTrips(
  legs: FlightLeg[],
  airports: AirportDirectory,
): { legs: FlightLeg[]; trips: Trip[] } {
  const live = legs.filter((l) => l.deletedAt === null).sort(compareLegs);
  const trips = chains(live)
    .map((group) => toTrip(group, airports))
    .sort(
      (a, b) =>
        compareText(a.startDate ?? '9999', b.startDate ?? '9999') || compareText(a.id, b.id),
    );
  const tripOf = new Map(trips.flatMap((t) => t.legIds.map((id) => [id, t.id] as const)));
  return {
    legs: legs
      .map((l) => ({ ...l, tripId: tripOf.get(l.id) ?? stableId('trip', l.id) }))
      .sort(compareLegs),
    trips,
  };
}

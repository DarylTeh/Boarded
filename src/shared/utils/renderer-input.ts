import type { AirportDirectory, FlightLeg, RendererInput, Trip, VideoConfig } from '../contracts';
import { greatCircleKm } from './geo';

const inRange = (date: string | null | undefined, range: VideoConfig['dateRange']) =>
  !range || (!!date && date >= range.from && date <= range.to);

/** Orders by instant when known: local clocks in different zones are not comparable. */
const chronoKey = ({ departureTime: t, sortKey, id }: FlightLeg) =>
  `${t?.utc ?? `${t?.localDate ?? '9999-99-99'}T${t?.localTime ?? '99:99'}`}|${sortKey}|${id}`;

/** A leg is flown (drawable and counted) unless cancelled, superseded or deleted. */
export const isActiveLeg = (leg: FlightLeg) =>
  leg.deletedAt === null && leg.status !== 'cancelled' && leg.status !== 'superseded';

export function buildRendererInput(
  legs: readonly FlightLeg[],
  trips: readonly Trip[],
  airports: AirportDirectory,
  config: VideoConfig,
): RendererInput {
  const selected = new Set(config.selectedTripIds);
  const dated = new Set(
    trips
      .filter((t) => selected.has(t.id) && inRange(t.startDate, config.dateRange))
      .map((t) => t.id),
  );
  const chosen = legs
    .filter((l) => l.deletedAt === null && dated.has(l.tripId))
    .sort((a, b) => (chronoKey(a) < chronoKey(b) ? -1 : 1));

  const out: RendererInput['legs'] = [];
  for (const leg of chosen) {
    const from = leg.departureAirport ? airports.find(leg.departureAirport) : null;
    const to = leg.arrivalAirport ? airports.find(leg.arrivalAirport) : null;
    if (!isActiveLeg(leg) || !from || !to) continue;
    const point = ({ iata, city, countryCode, latitude, longitude }: typeof from) => ({
      iata,
      city,
      countryCode,
      latitude,
      longitude,
    });
    out.push({
      legId: leg.id,
      tripId: leg.tripId,
      from: point(from),
      to: point(to),
      distanceKm: greatCircleKm(from, to),
      // Only flights are imported today; other modes come with other kinds of trip.
      mode: 'plane',
    });
  }
  return {
    config,
    legs: out,
    totalDistanceKm: out.reduce((sum, l) => sum + l.distanceKm, 0),
    excludedLegCount: chosen.length - out.length,
  };
}

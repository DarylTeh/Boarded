import type { Airport, AirportDirectory } from '../contracts';

export function createAirportDirectory(airports: readonly Airport[]): AirportDirectory {
  const byIata = new Map(airports.map((a) => [a.iata, a]));
  return { find: (iata) => byIata.get(iata.toUpperCase()) ?? null };
}

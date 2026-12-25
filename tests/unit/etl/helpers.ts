import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { createFlightHistoryService } from '../../../src/etl';
import {
  AirportSchema,
  type ExtractedFlight,
  type FlightLeg,
  type PersistenceRepository,
  type Trip,
} from '../../../src/shared/contracts';
import { createAirportDirectory } from '../../../src/shared/utils/airport-directory';
import { extractText } from '../extractors/helpers';

export { at, extractMock, extractText } from '../extractors/helpers';

const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

export const airports = createAirportDirectory(
  z.array(AirportSchema).parse(json('data/airports/airports.json')),
);

export function memoryRepository(): PersistenceRepository {
  const extractions = new Map<string, ExtractedFlight>();
  const legs = new Map<string, FlightLeg>();
  let trips: Trip[] = [];
  const copy = <T>(v: T): T => structuredClone(v);
  return {
    listAccounts: async () => [],
    saveAccount: async () => undefined,
    deleteAccount: async () => undefined,
    saveMessageRefs: async () => undefined,
    saveExtractions: async (v) => v.forEach((e) => extractions.set(e.extractionId, copy(e))),
    listExtractions: async () => copy([...extractions.values()]),
    listLegs: async (o) =>
      copy([...legs.values()].filter((l) => o?.includeDeleted || l.deletedAt === null)),
    saveLegs: async (v) => v.forEach((l) => legs.set(l.id, copy(l))),
    replaceTrips: async (v) => {
      trips = copy(v);
    },
    listTrips: async () => copy(trips),
  };
}

export const service = (repository = memoryRepository()) =>
  createFlightHistoryService({
    repository,
    airports,
    now: () => new Date('2026-12-01T00:00:00Z'),
  });

export interface Booking {
  id: string;
  at?: string;
  flight?: string;
  from?: string;
  to?: string;
  date?: string;
  dep?: string;
  arr?: string;
  intro?: string;
  reference?: string;
}

/** A confirmation in the labelled layout; omit a value with an empty string. */
export function booking(b: Booking): ExtractedFlight[] {
  const {
    flight = 'SQ 638',
    from = 'SIN',
    to = 'NRT',
    date = '14 Mar 2026',
    dep = '23:55',
    arr = '23:59',
    intro = 'Your booking is confirmed.',
    reference = 'ZQX7LM',
  } = b;
  const lines = [
    intro,
    reference && `Booking reference: ${reference}`,
    flight && `Flight: ${flight}`,
    from && `From: (${from})`,
    to && `To: (${to})`,
    date && `Departure: ${date} ${dep}`,
    date && `Arrival: ${date} ${arr}`,
  ];
  return extractText(lines.filter(Boolean).join('\n'), {
    messageId: b.id,
    receivedAt: b.at ?? '2026-01-01T00:00:00Z',
  });
}

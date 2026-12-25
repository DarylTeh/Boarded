/** Measures and prints real figures; thresholds only catch gross regressions. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFlightHistoryService } from '../../src/etl';
import { createSqliteRepository, openDatabase } from '../../src/persistence';
import type { Airport, ExtractedFlight } from '../../src/shared/contracts';
import { createAirportDirectory } from '../../src/shared/utils/airport-directory';

const airports = createAirportDirectory(
  JSON.parse(readFileSync('data/airports/airports.json', 'utf8')) as Airport[],
);
const PAIRS = [
  ['SIN', 'NRT'],
  ['NRT', 'SIN'],
  ['SIN', 'LHR'],
  ['LHR', 'SIN'],
] as const;

const time = (date: string, clock: string) => ({
  originalText: `${date} ${clock}`,
  localDate: date,
  localTime: clock,
  timeZoneText: null,
  timeZone: null,
  utc: null,
  confidence: 'high' as const,
});

function flights(count: number): ExtractedFlight[] {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10);
    const [from, to] = PAIRS[i % PAIRS.length] ?? PAIRS[0];
    return {
      extractionId: `x${i}`,
      flightNumber: `SQ${String((i % 900) + 100)}`,
      departureAirport: from,
      departureTime: time(date, '08:00'),
      arrivalAirport: to,
      arrivalTime: time(date, '18:00'),
      status: 'confirmed' as const,
      needsReview: false,
      missingFields: [],
      bookingReference: null,
      replaces: null,
      sourceMessageId: `m${i}`,
      sourceReceivedAt: '2026-01-01T00:00:00Z',
      ruleId: 'perf',
      extractorVersion: '1',
      originalValues: {},
    };
  });
}

describe('performance', () => {
  it('ingests 10,000 flights and reads them back', async () => {
    const repository = createSqliteRepository(openDatabase(':memory:'));
    const history = createFlightHistoryService({ repository, airports });
    const data = flights(10_000);
    await repository.saveExtractions(data);
    let start = performance.now();
    const result = await history.ingest([]);
    const ingestMs = performance.now() - start;
    start = performance.now();
    await history.snapshot();
    const snapshotMs = performance.now() - start;
    console.log(
      `ETL 10,000 legs: ingest ${ingestMs.toFixed(0)} ms (${(10_000 / (ingestMs / 1000)).toFixed(0)}/s), snapshot ${snapshotMs.toFixed(0)} ms`,
    );
    expect(result.legs).toHaveLength(10_000);
    expect(ingestMs).toBeLessThan(60_000);
  });
});

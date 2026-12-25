import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HistorySnapshot } from '../../../src/shared/contracts';
import { isActiveLeg } from '../../../src/shared/utils/renderer-input';
import { at, extractMock, memoryRepository, service } from './helpers';

interface Scenario {
  id: string;
  messageIds: string[];
  tripCount: number;
  legs: {
    flightNumber: string | null;
    from: string;
    to: string;
    date: string;
    status: string;
    active: boolean;
    sourceMessageIds: string[];
    needsReview?: boolean;
    missingFields?: string[];
  }[];
}

const { scenarios } = JSON.parse(readFileSync('tests/fixtures/expected-outcomes.json', 'utf8')) as {
  scenarios: Scenario[];
};

const summary = (snapshot: HistorySnapshot, expected: Scenario['legs']) =>
  snapshot.legs.map((leg, i) => ({
    flightNumber: leg.flightNumber,
    from: leg.departureAirport,
    to: leg.arrivalAirport,
    date: leg.departureTime?.localDate,
    status: leg.status,
    active: isActiveLeg(leg),
    sourceMessageIds: leg.sourceMessageIds,
    ...(expected[i]?.needsReview === undefined ? {} : { needsReview: leg.needsReview }),
    ...(expected[i]?.missingFields ? { missingFields: leg.missingFields } : {}),
  }));

async function ingestEach(ids: string[]) {
  const history = service(memoryRepository());
  for (const id of ids) await history.ingest(extractMock(id));
  return history.snapshot();
}

describe.each(scenarios)('scenario $id', (scenario) => {
  const check = (snapshot: HistorySnapshot) => {
    expect(summary(snapshot, scenario.legs)).toEqual(scenario.legs);
    expect(snapshot.trips).toHaveLength(scenario.tripCount);
  };

  it('matches the expected outcome', async () => {
    check(await ingestEach(scenario.messageIds));
  });

  it('is identical for any ingest order and for repeated ingest', async () => {
    const forward = await ingestEach(scenario.messageIds);
    const reversed = [...scenario.messageIds].reverse();
    expect(await ingestEach(reversed)).toEqual(forward);
    expect(await ingestEach([...reversed, ...scenario.messageIds, ...reversed])).toEqual(forward);
  });
});

describe('whole mock inbox', () => {
  const ids = scenarios.flatMap((s) => s.messageIds);
  // A fixed permutation, so a failure can be reproduced.
  const shuffled = ids.map((_, i) => at(ids, (i * 5 + 3) % ids.length));

  it('gives the same history in any order, batched or one at a time', async () => {
    const batch = await service().ingest(ids.flatMap(extractMock));
    expect(new Set(shuffled).size).toBe(ids.length);
    expect(await ingestEach(shuffled)).toEqual(batch);
    expect(batch.legs).toHaveLength(scenarios.flatMap((s) => s.legs).length);
    expect(batch.trips).toHaveLength(scenarios.reduce((n, s) => n + s.tripCount, 0));
  });
});

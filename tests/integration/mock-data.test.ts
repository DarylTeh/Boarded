import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AirportSchema,
  FlightNumberSchema,
  FlightStatusSchema,
  MessageContentSchema,
} from '../../src/shared/contracts';

const json = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

const Message = z.looseObject({ messageId: z.string(), content: MessageContentSchema });
const messages = readdirSync('data/mock-inbox').map((f) =>
  Message.parse(json(`data/mock-inbox/${f}`)),
);
const airports = z.array(AirportSchema).parse(json('data/airports/airports.json'));
const expected = z
  .object({
    scenarios: z.array(
      z.object({
        id: z.string(),
        messageIds: z.array(z.string()),
        legs: z.array(
          z.object({
            flightNumber: FlightNumberSchema.nullable(),
            from: z.string(),
            to: z.string(),
            status: FlightStatusSchema,
            sourceMessageIds: z.array(z.string()),
          }),
        ),
      }),
    ),
  })
  .parse(json('tests/fixtures/expected-outcomes.json'));

describe('mock dataset', () => {
  it('covers every message exactly once', () => {
    const used = expected.scenarios.flatMap((s) => s.messageIds).sort();
    expect(used).toEqual(messages.map((m) => m.messageId).sort());
  });

  it('includes the required scenarios', () => {
    expect(expected.scenarios.map((s) => s.id)).toEqual(
      expect.arrayContaining([
        'booking-sia-duplicate',
        'skyscanner-scoot-duplicate',
        'cancelled',
        'rebooked',
        'delayed',
        'partial-missing-flight-number',
        'multi-leg',
      ]),
    );
  });

  it('only references airports that exist', () => {
    const known = new Set(airports.map((a) => a.iata));
    for (const leg of expected.scenarios.flatMap((s) => s.legs)) {
      expect(known.has(leg.from), leg.from).toBe(true);
      expect(known.has(leg.to), leg.to).toBe(true);
    }
  });
});

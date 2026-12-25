import { describe, expect, it } from 'vitest';
import { normalizeFlightNumber } from '../../../src/etl/normalize';
import { deriveUtc } from '../../../src/etl/timezone';
import { parseFlightTime } from '../../../src/extractors/datetime';

function derive(text: string, zone: string | null) {
  const time = parseFlightTime(text);
  if (!time) throw new Error(`Unparsed time: ${text}`);
  return deriveUtc(time, zone);
}

describe('flight number normalization', () => {
  it.each([
    ['SQ 638', 'SQ638'],
    ['sq-638', 'SQ638'],
    ['EK 003', 'EK003'],
    ['3K 512', '3K512'],
    ['nonsense', null],
  ])('%s', (input, expected) => expect(normalizeFlightNumber(input)).toBe(expected));
});

describe('utc derivation', () => {
  it('uses the airport zone and keeps the written text', () => {
    expect(derive('14 Mar 2026 23:55', 'Asia/Singapore')).toMatchObject({
      originalText: '14 Mar 2026 23:55',
      localTime: '23:55',
      timeZone: 'Asia/Singapore',
      utc: '2026-03-14T15:55:00Z',
    });
  });

  it('prefers a written numeric offset', () => {
    expect(derive('2026-03-14 23:55 GMT+9', 'Asia/Singapore').utc).toBe('2026-03-14T14:55:00Z');
  });

  it('takes the earlier instant of a repeated hour and lowers confidence', () => {
    expect(derive('25 Oct 2026 01:30', 'Europe/London')).toMatchObject({
      utc: '2026-10-25T00:30:00Z',
      confidence: 'low',
    });
  });

  it('derives nothing for a skipped hour or an unknown zone', () => {
    expect(derive('29 Mar 2026 01:30', 'Europe/London')).toMatchObject({
      utc: null,
      confidence: 'low',
    });
    expect(derive('29 Mar 2026 09:00 IST', null).utc).toBeNull();
  });
});

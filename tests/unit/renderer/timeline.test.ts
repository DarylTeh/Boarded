import { describe, expect, it } from 'vitest';
import {
  createTimeline,
  formatKm,
  kmAt,
  legProgress,
  totalFrames,
} from '../../../src/renderer/timeline';
import { busyInput, makeInput, TOUR } from './fixtures';

describe('duration and frame counts', () => {
  it.each([
    [15, 30, 450],
    [30, 30, 900],
    [60, 30, 1800],
    [15, 60, 900],
    [60, 60, 3600],
  ] as const)('%i s at %i fps is %i frames', (durationSeconds, fps, frames) => {
    expect(totalFrames({ durationSeconds, fps })).toBe(frames);
    expect(createTimeline(makeInput([...TOUR], { durationSeconds, fps })).frames).toBe(frames);
  });

  it('fits 120 legs into 15 seconds, each with its own time and all finished', () => {
    const timeline = createTimeline(busyInput());
    expect(timeline.legs).toHaveLength(120);
    timeline.legs.forEach((leg, i) => {
      expect(leg.end).toBeGreaterThan(leg.start);
      if (i) expect(leg.start).toBeCloseTo(timeline.legs[i - 1]?.end as number);
      expect(legProgress(leg, timeline.journeyEnd)).toBe(1);
    });
    expect(timeline.journeyEnd).toBeLessThan(timeline.frames);
  });

  it('handles no legs', () => {
    const timeline = createTimeline(makeInput(['SIN']));
    expect(timeline.legs).toEqual([]);
    expect(kmAt(timeline, 0, 100)).toBe(0);
  });
});

describe('km counter', () => {
  const input = makeInput([...TOUR], { durationSeconds: 15 });
  const timeline = createTimeline(input);
  const values = Array.from({ length: 450 }, (_, f) => kmAt(timeline, input.totalDistanceKm, f));

  it('starts at zero, only increases and ends on the input total', () => {
    expect(values[0]).toBe(0);
    values.forEach((v, i) => i && expect(v).toBeGreaterThanOrEqual(values[i - 1] as number));
    expect(values[449]).toBe(input.totalDistanceKm);
  });

  it('formats with thousands separators', () => {
    expect(formatKm(0)).toBe('0 KM');
    expect(formatKm(999.4)).toBe('999 KM');
    expect(formatKm(12345.6)).toBe('12,346 KM');
    expect(formatKm(1234567)).toBe('1,234,567 KM');
  });
});

import { describe, expect, it } from 'vitest';
import { cameraPose } from '../../../src/renderer/camera';
import { badgesAt, journeyCities } from '../../../src/renderer/layout';
import { MAX_ROUTES, planRoutes } from '../../../src/renderer/routes';
import { activeLegIndex, createTimeline, kmAt } from '../../../src/renderer/timeline';
import type { RendererInput } from '../../../src/shared/contracts';
import { greatCircleKm } from '../../../src/shared/utils/geo';
import { makeInput, TOUR } from './fixtures';

const LEGS = 10_000;

/** 10,000 legs over 400 synthetic airports, so that airport pairs are mostly distinct. */
function hugeInput(): RendererInput {
  const code = (n: number) =>
    String.fromCharCode(
      65 + (Math.floor(n / 676) % 26),
      65 + (Math.floor(n / 26) % 26),
      65 + (n % 26),
    );
  const airport = (n: number) => ({
    iata: code(n),
    city: `City ${n}`,
    countryCode: 'SG',
    latitude: ((n * 37) % 130) - 60,
    longitude: ((n * 101) % 360) - 180,
  });
  const legs = Array.from({ length: LEGS }, (_, i) => {
    const from = airport((i * 7) % 400);
    const to = airport(((i + 1) * 7 + Math.floor(i / 400)) % 400);
    const distanceKm = greatCircleKm(from, to);
    return { legId: `l${i}`, tripId: 't', from, to, distanceKm, mode: 'plane' as const };
  });
  const base = makeInput(['SIN'], { durationSeconds: 15 });
  return { ...base, legs, totalDistanceKm: legs.reduce((sum, l) => sum + l.distanceKm, 0) };
}

describe('10,000 legs', () => {
  const input = hugeInput();
  const timeline = createTimeline(input);
  const cities = journeyCities(input, timeline);

  it('caps drawn routes and keeps every leg in the schedule and total', () => {
    expect(timeline.legs).toHaveLength(LEGS);
    expect(timeline.plan.routes).toHaveLength(MAX_ROUTES);
    expect(timeline.plan.stops.length).toBeLessThanOrEqual(MAX_ROUTES * 2);
    expect(kmAt(timeline, input.totalDistanceKm, timeline.journeyEnd)).toBe(input.totalDistanceKm);
    expect(kmAt(timeline, input.totalDistanceKm, 449)).toBe(input.totalDistanceKm);
    expect(planRoutes(input)).toEqual(timeline.plan);
  });

  it('looks up the active leg and distance exactly as a full scan would', () => {
    for (const frame of [0, 36, 100.5, 200, 365.9, 449]) {
      const scan = timeline.legs.findIndex((leg) => frame < leg.end);
      const index = scan === -1 ? LEGS - 1 : scan;
      expect(activeLegIndex(timeline, frame)).toBe(index);
      const flownBefore = input.legs.slice(0, index).reduce((sum, l) => sum + l.distanceKm, 0);
      const km = kmAt(timeline, input.totalDistanceKm, frame);
      expect(km).toBeGreaterThanOrEqual(flownBefore - 1e-6);
      expect(km).toBeLessThanOrEqual(input.totalDistanceKm);
    }
  });

  it('computes a frame of camera and badges quickly, without camera jumps', () => {
    let previous = cameraPose(timeline, 0, 30);
    const start = performance.now();
    for (let frame = 1; frame < timeline.frames; frame++) {
      const pose = cameraPose(timeline, frame, 30);
      expect(pose.direction.angleTo(previous.direction)).toBeLessThan(0.16);
      previous = pose;
      expect(badgesAt({ input, timeline, cities }, frame).length).toBeLessThanOrEqual(8);
    }
    const perFrame = (performance.now() - start) / timeline.frames;
    console.log(`10,000 legs: camera and badges ${perFrame.toFixed(1)} ms per frame`);
    expect(perFrame).toBeLessThan(50);
  });

  it('draws every airport pair once, whichever direction it was flown', () => {
    const plan = planRoutes(makeInput([...TOUR, 'CDG', 'LHR']));
    expect(new Set(plan.routes.map((r) => r.key)).size).toBe(plan.routes.length);
    expect(plan.routes.find((r) => r.key === 'CDG-LHR')?.flights).toBe(2);
  });
});

import type { RendererInput, VideoConfig } from '../../../src/shared/contracts';
import { DEFAULT_VIDEO_CONFIG } from '../../../src/shared/constants/video';
import { greatCircleKm } from '../../../src/shared/utils/geo';

type Point = RendererInput['legs'][number]['from'];

const point = (
  iata: string,
  city: string,
  countryCode: string,
  latitude: number,
  longitude: number,
): Point => ({ iata, city, countryCode, latitude, longitude });

export const AIRPORTS = {
  SIN: point('SIN', 'Singapore', 'SG', 1.35, 103.99),
  HKG: point('HKG', 'Hong Kong', 'HK', 22.31, 113.91),
  NRT: point('NRT', 'Tokyo', 'JP', 35.77, 140.39),
  SFO: point('SFO', 'San Francisco', 'US', 37.62, -122.38),
  LHR: point('LHR', 'London', 'GB', 51.47, -0.45),
  CDG: point('CDG', 'Paris', 'FR', 49.01, 2.55),
};

export function makeInput(
  codes: (keyof typeof AIRPORTS)[],
  config: Partial<VideoConfig> = {},
): RendererInput {
  const legs = codes.slice(1).map((code, i) => {
    const from = AIRPORTS[codes[i] as keyof typeof AIRPORTS];
    const to = AIRPORTS[code];
    const distanceKm = greatCircleKm(from, to);
    return { legId: `leg-${i}`, tripId: 'trip', from, to, distanceKm, mode: 'plane' as const };
  });
  return {
    config: { ...DEFAULT_VIDEO_CONFIG, ...config },
    legs,
    totalDistanceKm: legs.reduce((sum, leg) => sum + leg.distanceKm, 0),
    excludedLegCount: 0,
  };
}

export const TOUR = ['SIN', 'HKG', 'NRT', 'SFO', 'LHR', 'CDG', 'SIN'] as const;

/** Many legs in the shortest video. */
export const busyInput = (): RendererInput =>
  makeInput(
    Array.from({ length: 121 }, (_, i) => TOUR[i % 6] as (typeof TOUR)[number]),
    { durationSeconds: 15 },
  );

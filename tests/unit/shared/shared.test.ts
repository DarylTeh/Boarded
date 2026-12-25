import { describe, expect, it } from 'vitest';
import { DEFAULT_VIDEO_CONFIG } from '../../../src/shared/constants/video';
import type { Airport, FlightLeg, Trip } from '../../../src/shared/contracts';
import { buildRendererInput } from '../../../src/shared/utils/renderer-input';
import { greatCircleKm } from '../../../src/shared/utils/geo';
import { stableId } from '../../../src/shared/utils/ids';

describe('shared utils', () => {
  it('measures SIN to LHR at about 10,880 km', () => {
    const km = greatCircleKm(
      { latitude: 1.35019, longitude: 103.994003 },
      { latitude: 51.470748, longitude: -0.459909 },
    );
    expect(km).toBeGreaterThan(10_800);
    expect(km).toBeLessThan(10_960);
  });

  it('produces stable, distinct ids', () => {
    expect(stableId('leg', 'SQ638', null)).toBe(stableId('leg', 'SQ638', null));
    expect(stableId('leg', 'SQ638')).not.toBe(stableId('leg', 'SQ639'));
  });
});

describe('video leg order', () => {
  it('follows the instant of departure, not the local clock', () => {
    const at = (localTime: string, utc: string) => ({
      originalText: localTime,
      localDate: '2026-03-02',
      localTime,
      timeZoneText: null,
      timeZone: null,
      utc,
      confidence: 'high' as const,
    });
    const leg = (id: string, from: string, to: string, time: ReturnType<typeof at>) =>
      ({
        id,
        tripId: 't',
        departureAirport: from,
        arrivalAirport: to,
        departureTime: time,
        status: 'confirmed',
        deletedAt: null,
        sortKey: id,
      }) as FlightLeg;
    const airport = (iata: string) => ({
      iata,
      city: iata,
      countryCode: 'NZ',
      latitude: 0,
      longitude: 0,
    });
    const input = buildRendererInput(
      [
        leg('second', 'HNL', 'LAX', at('13:00', '2026-03-02T23:00:00Z')),
        leg('first', 'AKL', 'HNL', at('22:00', '2026-03-02T09:00:00Z')),
      ],
      [{ id: 't', startDate: '2026-03-02' } as Trip],
      { find: (code) => airport(code) as Airport },
      { ...DEFAULT_VIDEO_CONFIG, selectedTripIds: ['t'] },
    );
    expect(input.legs.map((l) => l.legId)).toEqual(['first', 'second']);
  });
});

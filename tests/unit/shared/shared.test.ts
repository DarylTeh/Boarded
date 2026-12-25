import { describe, expect, it } from 'vitest';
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

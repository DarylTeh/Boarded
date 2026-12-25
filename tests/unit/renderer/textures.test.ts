import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { seededRandom, TEXTURE_SEED } from '../../../src/renderer/textures';

const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../public/globe/${name}`, import.meta.url), 'utf8'));

describe('textures', () => {
  it('uses a repeatable seeded generator', () => {
    const run = () => {
      const random = seededRandom(TEXTURE_SEED);
      return Array.from({ length: 100 }, random);
    };
    expect(run()).toEqual(run());
    expect(run().every((v) => v >= 0 && v < 1)).toBe(true);
  });

  it('ships globe data with coordinates in range', () => {
    const land = read('land.json') as number[][];
    const lights = read('lights.json') as number[];
    for (const list of [...land, lights]) {
      expect(list.length % 2).toBe(0);
      expect(list.every((v, i) => Math.abs(v) <= (i % 2 ? 90 : 180))).toBe(true);
    }
  });
});

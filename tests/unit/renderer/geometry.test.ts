import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  arcGround,
  arcHeight,
  arcPoint,
  arcTangent,
  createArc,
  latLonToVector,
  planeQuaternion,
  routeColor,
} from '../../../src/renderer/geometry';
import { ROUTE_COLORS } from '../../../src/shared/constants/video';
import { AIRPORTS } from './fixtures';

const samples = Array.from({ length: 201 }, (_, i) => i / 200);
const axisOf = (v: Vector3, position: Vector3, tangent: Vector3) =>
  v.clone().applyQuaternion(planeQuaternion(position, tangent));

describe('interpolation', () => {
  it('maps coordinates to the documented axes', () => {
    expect(latLonToVector({ latitude: 90, longitude: 0 }).y).toBeCloseTo(1);
    expect(latLonToVector({ latitude: 0, longitude: 0 }).z).toBeCloseTo(1);
    expect(latLonToVector({ latitude: 0, longitude: 90 }).x).toBeCloseTo(1);
  });

  it('starts and ends on the airports and moves at a constant angle', () => {
    const arc = createArc(AIRPORTS.SIN, AIRPORTS.LHR);
    expect(arcGround(arc, 0).distanceTo(latLonToVector(AIRPORTS.SIN))).toBeLessThan(1e-9);
    expect(arcGround(arc, 1).distanceTo(latLonToVector(AIRPORTS.LHR))).toBeLessThan(1e-9);
    expect(arcGround(arc, 0.25).angleTo(arc.start)).toBeCloseTo(arc.angle / 4);
  });

  it('stays finite for identical and antipodal airports', () => {
    const origin = { latitude: 0, longitude: 0 };
    for (const to of [origin, { latitude: 0, longitude: 180 }]) {
      const arc = createArc(origin, to);
      for (const t of [0, 0.5, 1]) {
        expect(arcPoint(arc, t).toArray().every(Number.isFinite)).toBe(true);
        expect(arcTangent(arc, t).length()).toBeCloseTo(1);
      }
    }
  });
});

describe('elevation', () => {
  it('rises above the surface, peaks mid-flight and lands again', () => {
    const arc = createArc(AIRPORTS.SIN, AIRPORTS.SFO);
    const radii = samples.map((t) => arcPoint(arc, t).length());
    expect(Math.min(...radii)).toBeGreaterThan(1);
    expect(Math.max(...radii)).toBeCloseTo(radii[100] as number);
    expect(radii[200]).toBeCloseTo(radii[0] as number);
  });

  it('grows with distance up to a cap', () => {
    expect(arcHeight(0.05)).toBeLessThan(arcHeight(1));
    expect(arcHeight(3.1)).toBe(0.26);
  });
});

describe('orientation', () => {
  it('has an analytic tangent matching the curve', () => {
    const arc = createArc(AIRPORTS.HKG, AIRPORTS.SFO);
    for (const t of [0.1, 0.5, 0.9]) {
      const numeric = arcPoint(arc, t + 1e-5)
        .sub(arcPoint(arc, t - 1e-5))
        .normalize();
      expect(numeric.angleTo(arcTangent(arc, t))).toBeLessThan(1e-3);
    }
  });

  it('keeps the nose on the tangent and the top away from the globe, without flips', () => {
    for (const to of [AIRPORTS.LHR, AIRPORTS.SFO]) {
      const arc = createArc(AIRPORTS.SIN, to);
      let previousUp: Vector3 | null = null;
      for (const t of samples) {
        const position = arcPoint(arc, t);
        const tangent = arcTangent(arc, t);
        const nose = axisOf(new Vector3(0, 0, 1), position, tangent);
        const up = axisOf(new Vector3(0, 1, 0), position, tangent);
        expect(nose.angleTo(tangent)).toBeLessThan(1e-6);
        expect(up.dot(position)).toBeGreaterThan(0);
        if (previousUp) expect(up.angleTo(previousUp)).toBeLessThan(0.1);
        previousUp = up;
      }
    }
  });
});

describe('colors', () => {
  it('cycles the five route colours in order', () => {
    expect([0, 1, 2, 3, 4].map(routeColor)).toEqual([...ROUTE_COLORS]);
    expect(routeColor(5)).toBe(ROUTE_COLORS[0]);
    expect(routeColor(12)).toBe(ROUTE_COLORS[2]);
  });
});

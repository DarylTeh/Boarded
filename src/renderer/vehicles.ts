import { Shape, ShapeGeometry } from 'three';
import type { TransportMode } from '../shared/contracts';

type Outline = readonly (readonly [number, number])[];

/**
 * Right half of each icon seen from above, front first, within a 2 x 2 box. The left half is
 * mirrored. To add a way of travelling, add its outline here and its mode to TransportModeSchema.
 */
const OUTLINES: Record<TransportMode, Outline> = {
  plane: [
    [0, 1],
    [0.11, 0.82],
    [0.13, 0.3],
    [0.95, -0.2],
    [0.95, -0.38],
    [0.13, -0.12],
    [0.1, -0.62],
    [0.4, -0.86],
    [0.4, -1],
    [0, -0.88],
  ],
  car: [
    [0, 1],
    [0.36, 0.96],
    [0.5, 0.78],
    [0.5, 0.62],
    [0.62, 0.6],
    [0.62, 0.3],
    [0.5, 0.28],
    [0.5, -0.3],
    [0.62, -0.32],
    [0.62, -0.62],
    [0.5, -0.64],
    [0.5, -0.86],
    [0.36, -1],
    [0, -1],
  ],
  train: [
    [0, 1],
    [0.16, 0.9],
    [0.3, 0.62],
    [0.34, 0.3],
    [0.34, -0.2],
    [0.26, -0.24],
    [0.26, -0.3],
    [0.34, -0.34],
    [0.34, -1],
    [0, -1],
  ],
  bus: [
    [0, 1],
    [0.42, 1],
    [0.5, 0.9],
    [0.5, 0.8],
    [0.64, 0.78],
    [0.64, 0.68],
    [0.5, 0.66],
    [0.5, -0.92],
    [0.42, -1],
    [0, -1],
  ],
};

/** Flat silhouette in the XZ plane, front along +Z. */
export function vehicleGeometry(mode: TransportMode): ShapeGeometry {
  const half = OUTLINES[mode];
  const left = half
    .slice(1, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as const);
  const shape = new Shape();
  [...half, ...left].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  return new ShapeGeometry(shape).rotateX(Math.PI / 2);
}

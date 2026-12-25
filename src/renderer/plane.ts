import { Shape, ShapeGeometry } from 'three';

/** Flat airliner silhouette in the XZ plane, nose along +Z. */
export function planeGeometry(): ShapeGeometry {
  // Right half from nose to tail; mirrored for the left.
  const half: [number, number][] = [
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
  ];
  const left = half
    .slice(1, -1)
    .reverse()
    .map(([x, y]) => [-x, y] as const);
  const shape = new Shape();
  [...half, ...left].forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  return new ShapeGeometry(shape).rotateX(Math.PI / 2);
}

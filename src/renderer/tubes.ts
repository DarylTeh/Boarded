import { CatmullRomCurve3, TubeGeometry, Vector3 } from 'three';
import type { LatLon } from '../shared/utils/geo';
import { arcPoint, createArc } from './geometry';

export interface TubeDetail {
  segments: number;
  sides: number;
}

export const FULL_DETAIL: TubeDetail = { segments: 128, sides: 8 };
export const LOW_DETAIL: TubeDetail = { segments: 48, sides: 5 };

export const CORE_RADIUS = 0.0042;
export const GLOW_RADIUS = 0.013;

export interface ArcTubes {
  core: TubeGeometry;
  glow: TubeGeometry;
}

/** Null for a leg that starts and ends at one airport: there is no curve to draw. */
export function arcTubes(from: LatLon, to: LatLon, detail: TubeDetail): ArcTubes | null {
  const arc = createArc(from, to);
  if (arc.angle < 1e-6) return null;
  const points: Vector3[] = [];
  const steps = detail.segments / 2;
  for (let s = 0; s <= steps; s++) points.push(arcPoint(arc, s / steps));
  const curve = new CatmullRomCurve3(points);
  const tube = (radius: number) => new TubeGeometry(curve, detail.segments, radius, detail.sides);
  return { core: tube(CORE_RADIUS), glow: tube(GLOW_RADIUS) };
}

export const disposeTubes = (tubes: ArcTubes | null): void => {
  tubes?.core.dispose();
  tubes?.glow.dispose();
};

/** Least-recently-added cache, so scrubbing does not rebuild and memory stays bounded. */
export class TubeCache {
  private readonly entries = new Map<string, ArcTubes | null>();

  constructor(private readonly limit: number) {}

  get(key: string, from: LatLon, to: LatLon): ArcTubes | null {
    const found = this.entries.get(key);
    if (found !== undefined) return found;
    const oldest = this.entries.keys().next();
    if (this.entries.size >= this.limit && !oldest.done) {
      disposeTubes(this.entries.get(oldest.value) ?? null);
      this.entries.delete(oldest.value);
    }
    const built = arcTubes(from, to, FULL_DETAIL);
    this.entries.set(key, built);
    return built;
  }

  dispose(): void {
    this.entries.forEach(disposeTubes);
    this.entries.clear();
  }
}

import { Vector3 } from 'three';
import type { RendererInput, VideoConfig } from '../shared/contracts';
import { arcGround, createArc, type Arc } from './geometry';
import { planRoutes, type RoutePlan } from './routes';

/** Shared by the preview, the bundle entry and the Node exporter. */
export const COMPOSITION_ID = 'TravelWrapped';

export const totalFrames = (config: Pick<VideoConfig, 'durationSeconds' | 'fps'>): number =>
  config.durationSeconds * config.fps;

export interface ScheduledLeg {
  arc: Arc;
  distanceKm: number;
  /** Frame positions; fractional so that any number of legs fits the duration. */
  start: number;
  end: number;
}

export interface Timeline {
  frames: number;
  introFrames: number;
  journeyEnd: number;
  legs: ScheduledLeg[];
  /** Precomputed once so that no per-frame work grows with the number of legs. */
  kmBefore: number[];
  overview: Vector3;
  plan: RoutePlan;
}

/** Share of a leg's slot spent flying; the rest is a pause on arrival. */
const FLIGHT_SHARE = 0.86;

export function createTimeline(input: RendererInput): Timeline {
  const { fps } = input.config;
  const frames = totalFrames(input.config);
  const introFrames = Math.round(fps * 1.2);
  const journeyEnd = frames - Math.round(fps * 2.8);
  const arcs = input.legs.map((leg) => createArc(leg.from, leg.to));
  const weights = arcs.map((arc) => 0.6 + arc.angle);
  const sum = weights.reduce((a, b) => a + b, 0);
  let cursor = introFrames;
  const legs = arcs.map((arc, i) => {
    const start = cursor;
    cursor += ((journeyEnd - introFrames) * (weights[i] as number)) / sum;
    const end = i === arcs.length - 1 ? journeyEnd : cursor;
    return { arc, distanceKm: input.legs[i]?.distanceKm ?? 0, start, end };
  });
  const kmBefore = [0];
  const ends = new Vector3();
  for (const [i, leg] of legs.entries()) {
    kmBefore.push((kmBefore[i] as number) + leg.distanceKm);
    ends.add(leg.arc.start).add(arcGround(leg.arc, 1));
  }
  const first = legs[0]?.arc.start ?? new Vector3(0, 0, 1);
  const overview = ends.lengthSq() < 0.04 ? first.clone() : ends.normalize();
  const plan = planRoutes(input);
  return { frames, introFrames, journeyEnd, legs, kmBefore, overview, plan };
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const smoothstep = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Flown fraction of one leg at a frame, eased. */
export const legProgress = (leg: ScheduledLeg, frame: number): number =>
  smoothstep((frame - leg.start) / ((leg.end - leg.start) * FLIGHT_SHARE));

/** Index of the leg whose slot contains the frame; clamped to the first and last. */
export function activeLegIndex(timeline: Timeline, frame: number): number {
  let low = 0;
  let high = timeline.legs.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frame < (timeline.legs[middle] as ScheduledLeg).end) high = middle;
    else low = middle + 1;
  }
  return timeline.legs.length ? low : -1;
}

/** Kilometres shown by the counter. Ends exactly on the input total. */
export function kmAt(timeline: Timeline, totalDistanceKm: number, frame: number): number {
  if (timeline.legs.length === 0 || frame >= timeline.journeyEnd) return totalDistanceKm;
  const index = activeLegIndex(timeline, frame);
  const leg = timeline.legs[index] as ScheduledLeg;
  const flown = (timeline.kmBefore[index] as number) + leg.distanceKm * legProgress(leg, frame);
  return Math.min(flown, totalDistanceKm);
}

/** XX,XXX without locale data, so every machine prints the same text. */
export const formatKm = (km: number): string =>
  `${String(Math.round(km)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} KM`;

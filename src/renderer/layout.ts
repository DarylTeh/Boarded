import { PerspectiveCamera } from 'three';
import type { RendererInput, VideoConfig } from '../shared/contracts';
import { layoutBadges, type BadgeRequest, type PlacedBadge, type Rect } from './badges';
import { applyPose, cameraPose, facesCamera, projectToScreen } from './camera';
import { arcPoint, latLonToVector } from './geometry';
import { activeLegIndex, clamp01, legProgress, type Timeline } from './timeline';

export const HEADER_HEIGHT = 190;
export const PILL_HEIGHT = 112;
export const BADGE_HEIGHT = 80;
const PLANE_CLEARANCE = 104;

/** Screen area of the plane while it is on the visible side of the globe. */
export function planeRect(
  camera: PerspectiveCamera,
  timeline: Timeline,
  config: VideoConfig,
  frame: number,
): Rect | null {
  const leg = timeline.legs[activeLegIndex(timeline, frame)];
  if (!leg || frame >= timeline.journeyEnd) return null;
  const position = arcPoint(leg.arc, legProgress(leg, frame));
  if (position.dot(camera.position) <= 0.9) return null;
  const { x, y } = projectToScreen(camera, position, config);
  const half = PLANE_CLEARANCE / 2;
  return { x: x - half, y: y - half, width: PLANE_CLEARANCE, height: PLANE_CLEARANCE };
}

export const safeArea = ({ width, height, safeZone }: VideoConfig): Rect => ({
  x: safeZone.left,
  y: safeZone.top,
  width: width - safeZone.left - safeZone.right,
  height: height - safeZone.top - safeZone.bottom,
});

export const headerRect = (config: VideoConfig): Rect => ({
  ...safeArea(config),
  height: HEADER_HEIGHT,
});

export const pillRect = (config: VideoConfig): Rect => {
  const area = safeArea(config);
  return { ...area, y: area.y + area.height - PILL_HEIGHT, height: PILL_HEIGHT };
};

export interface City {
  iata: string;
  city: string;
  countryCode: string;
  latitude: number;
  longitude: number;
  /** First frame at which the city is labelled. */
  appearsAt: number;
}

/** Unique airports by code, with the frame each is first labelled. */
export function journeyCities(input: RendererInput, timeline: Timeline): Map<string, City> {
  const cities = new Map<string, City>();
  input.legs.forEach((leg, i) => {
    const start = timeline.legs[i]?.start ?? 0;
    for (const [point, appearsAt] of [
      [leg.from, i === 0 ? 0 : start],
      [leg.to, start],
    ] as const) {
      if (!cities.has(point.iata)) cities.set(point.iata, { ...point, appearsAt });
    }
  });
  return cities;
}

/** Bounds on the per-frame search for cities to label. */
const RECENT_LEGS = 60;
const RECENT_CITIES = 24;

/** Codes of the most recently visited airports, newest first. */
function recentCities(input: RendererInput, index: number): string[] {
  const codes = new Set<string>();
  const oldest = Math.max(0, index - RECENT_LEGS);
  for (let i = index; i >= oldest && codes.size < RECENT_CITIES; i--) {
    const leg = input.legs[i];
    if (leg) codes.add(leg.to.iata).add(leg.from.iata);
  }
  return [...codes];
}

export const badgeWidth = (city: City): number =>
  Math.round(92 + Math.min(230, Math.max(city.iata.length * 24, city.city.length * 12.5)));

export interface Badge extends PlacedBadge {
  city: City;
  opacity: number;
}

interface Scene {
  input: RendererInput;
  timeline: Timeline;
  cities: Map<string, City>;
}

function placeAt({ input, timeline, cities }: Scene, frame: number): PlacedBadge[] {
  const { config } = input;
  const camera = applyPose(
    new PerspectiveCamera(),
    cameraPose(timeline, frame, config.fps),
    config,
  );
  const index = activeLegIndex(timeline, frame);
  const active = input.legs[index];
  const inOutro = frame >= timeline.journeyEnd;
  const requests: BadgeRequest[] = [];
  recentCities(input, index).forEach((code, age) => {
    const city = cities.get(code) as City;
    const surface = latLonToVector(city);
    if (frame < city.appearsAt || !facesCamera(camera, surface)) return;
    const { x, y } = projectToScreen(camera, surface, config);
    const focus = inOutro ? 0 : code === active?.to.iata ? 2 : 0;
    const origin = !inOutro && code === active?.from.iata ? 1 : 0;
    requests.push({
      id: code,
      anchorX: x,
      anchorY: y,
      width: badgeWidth(city),
      height: BADGE_HEIGHT,
      priority: (focus + origin) * 1000 + RECENT_CITIES - age,
    });
  });
  const plane = planeRect(camera, timeline, config, frame);
  return layoutBadges(
    requests,
    safeArea(config),
    [headerRect(config), pillRect(config)],
    plane ? [plane] : [],
  );
}

/** Badges for a frame. Opacity follows recent placement, which softens appearing and leaving. */
export function badgesAt(scene: Scene, frame: number): Badge[] {
  const history = [2, 4, 6].map(
    (back) => new Set(placeAt(scene, Math.max(0, frame - back)).map((b) => b.id)),
  );
  return placeAt(scene, frame).map((placed) => {
    const city = scene.cities.get(placed.id) as City;
    const seen = history.filter((ids) => ids.has(placed.id)).length;
    const age = city.appearsAt === 0 ? 1 : clamp01((frame - city.appearsAt) / 8);
    return { ...placed, city, opacity: ((1 + seen) / 4) * age };
  });
}

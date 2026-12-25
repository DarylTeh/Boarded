import { PerspectiveCamera, Vector3 } from 'three';
import type { VideoConfig } from '../shared/contracts';
import { arcGround, latLonToVector } from './geometry';
import { activeLegIndex, legProgress, smoothstep, type Timeline } from './timeline';

export interface CameraPose {
  /** Unit vector from the globe centre towards the camera. */
  direction: Vector3;
  distance: number;
}

const OVERVIEW_DISTANCE = 6;
const MAX_LATITUDE = 58;

const clampLatitude = (direction: Vector3): Vector3 => {
  const limit = Math.sin((MAX_LATITUDE * Math.PI) / 180);
  const v = direction.clone().normalize();
  if (Math.abs(v.y) <= limit) return v;
  const horizontal = Math.hypot(v.x, v.z);
  const scale = horizontal > 1e-9 ? Math.sqrt(1 - limit * limit) / horizontal : 0;
  return new Vector3(v.x * scale, Math.sign(v.y) * limit, scale ? v.z * scale : 0.53).normalize();
};

/** Above this many legs per journey frame, chasing single flights would only jitter. */
const DENSE_LEGS_PER_FRAME = 0.5;

const isDense = (timeline: Timeline): boolean =>
  timeline.legs.length > (timeline.journeyEnd - timeline.introFrames) * DENSE_LEGS_PER_FRAME;

/** A slow orbit that arrives on the overview as the journey ends. */
function orbit(timeline: Timeline, frame: number, fps: number): CameraPose {
  const angle = (Math.min(0, frame - timeline.journeyEnd) / fps) * 0.12;
  const axis = new Vector3(0, 1, 0);
  return { direction: timeline.overview.clone().applyAxisAngle(axis, angle), distance: 5 };
}

function followTarget(timeline: Timeline, frame: number): CameraPose {
  const leg = timeline.legs[activeLegIndex(timeline, frame)];
  if (!leg) throw new Error('followTarget needs at least one leg');
  return {
    direction: arcGround(leg.arc, legProgress(leg, frame)),
    distance: Math.min(5.6, 3.7 + leg.arc.angle * 1.1),
  };
}

/** Moving average of the follow target: a pure function of the frame, with no jumps between legs. */
function smoothedFollow(timeline: Timeline, frame: number, fps: number): CameraPose {
  const samples = 12;
  const step = (fps * 0.9) / samples;
  const direction = new Vector3();
  let distance = 0;
  let weightSum = 0;
  for (let k = -samples; k <= samples; k++) {
    const weight = samples + 1 - Math.abs(k);
    const target = followTarget(timeline, frame + k * step);
    direction.addScaledVector(target.direction, weight);
    distance += target.distance * weight;
    weightSum += weight;
  }
  if (direction.lengthSq() < 1e-6) direction.copy(followTarget(timeline, frame).direction);
  return { direction: direction.normalize(), distance: distance / weightSum };
}

export function cameraPose(timeline: Timeline, frame: number, fps: number): CameraPose {
  if (timeline.legs.length === 0) {
    const drift = latLonToVector({ latitude: 18, longitude: 60 + (frame / fps) * 7 });
    return { direction: drift, distance: OVERVIEW_DISTANCE };
  }
  const follow = isDense(timeline)
    ? orbit(timeline, frame, fps)
    : smoothedFollow(timeline, frame, fps);
  const intro = 1 - smoothstep(frame / (timeline.introFrames * 1.5));
  const outro = smoothstep((frame - timeline.journeyEnd + fps * 0.2) / (fps * 1.8));
  const direction = follow.direction.lerp(timeline.overview, outro);
  if (direction.lengthSq() < 1e-6) direction.copy(timeline.overview);
  const distance = follow.distance + (OVERVIEW_DISTANCE - follow.distance) * outro;
  return { direction: clampLatitude(direction), distance: distance + intro * 1.4 };
}

/** Same camera for the WebGL scene and the HTML overlay; the globe sits mid safe area. */
export function applyPose(
  camera: PerspectiveCamera,
  pose: CameraPose,
  config: VideoConfig,
): PerspectiveCamera {
  const { width, height, safeZone } = config;
  camera.fov = 40;
  camera.aspect = width / height;
  camera.near = 0.1;
  camera.far = 200;
  camera.position.copy(pose.direction).multiplyScalar(pose.distance);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  const shiftX = (safeZone.right - safeZone.left) / 2;
  const shiftY = (safeZone.bottom - safeZone.top) / 2;
  camera.setViewOffset(width, height, shiftX, shiftY, width, height);
  camera.updateMatrixWorld();
  return camera;
}

/** Canvas pixel position of a world point. */
export function projectToScreen(
  camera: PerspectiveCamera,
  point: Vector3,
  config: VideoConfig,
): { x: number; y: number } {
  const ndc = point.clone().project(camera);
  return { x: ((ndc.x + 1) / 2) * config.width, y: ((1 - ndc.y) / 2) * config.height };
}

/** True when a surface point faces the camera, a little inside the horizon. */
export const facesCamera = (camera: PerspectiveCamera, surface: Vector3): boolean =>
  surface.dot(camera.position) > 1.12;

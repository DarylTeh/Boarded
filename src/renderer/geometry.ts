import { Matrix4, Quaternion, Vector3 } from 'three';
import { ROUTE_COLORS } from '../shared/constants/video';
import type { LatLon } from '../shared/utils/geo';

/** Unit sphere: +Y north pole, +Z at latitude 0 longitude 0, +X at 90 degrees east. */
export function latLonToVector(point: LatLon): Vector3 {
  const lat = (point.latitude * Math.PI) / 180;
  const lon = (point.longitude * Math.PI) / 180;
  return new Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
}

/** Rotation axis from a to b; a fixed perpendicular for identical or antipodal points. */
function greatCircleAxis(a: Vector3, b: Vector3): Vector3 {
  const axis = new Vector3().crossVectors(a, b);
  if (axis.lengthSq() > 1e-12) return axis.normalize();
  const helper = Math.abs(a.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  return helper.cross(a).normalize();
}

export interface Arc {
  start: Vector3;
  axis: Vector3;
  angle: number;
  height: number;
}

/** Peak height above the unit sphere; longer flights climb higher, within bounds. */
export const arcHeight = (angle: number): number => Math.min(0.26, 0.012 + angle * 0.11);

export function createArc(from: LatLon, to: LatLon): Arc {
  const start = latLonToVector(from);
  const end = latLonToVector(to);
  const angle = start.angleTo(end);
  return { start, axis: greatCircleAxis(start, end), angle, height: arcHeight(angle) };
}

/** Surface direction at fraction t of the great circle. */
export const arcGround = (arc: Arc, t: number): Vector3 =>
  arc.start.clone().applyAxisAngle(arc.axis, arc.angle * t);

export const SURFACE_LIFT = 0.004;

export const arcPoint = (arc: Arc, t: number): Vector3 =>
  arcGround(arc, t).multiplyScalar(1 + SURFACE_LIFT + arc.height * Math.sin(Math.PI * t));

/** Analytic unit tangent of the elevated curve; defined even for zero-length legs. */
export function arcTangent(arc: Arc, t: number): Vector3 {
  const ground = arcGround(arc, t);
  const radius = 1 + SURFACE_LIFT + arc.height * Math.sin(Math.PI * t);
  const along = new Vector3().crossVectors(arc.axis, ground).multiplyScalar(arc.angle * radius);
  const climb = ground.multiplyScalar(arc.height * Math.PI * Math.cos(Math.PI * t));
  const tangent = along.add(climb);
  if (tangent.lengthSq() < 1e-12) tangent.crossVectors(arc.axis, arc.start);
  return tangent.normalize();
}

/**
 * Orientation with local +Z along the tangent and local +Y away from the globe. Up comes from the
 * radial direction each time, so the model cannot roll over between frames.
 */
export function planeQuaternion(position: Vector3, tangent: Vector3): Quaternion {
  const forward = tangent.clone().normalize();
  const radial = position.clone().normalize();
  const up = radial.addScaledVector(forward, -radial.dot(forward)).normalize();
  const side = new Vector3().crossVectors(up, forward);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, up, forward));
}

export const routeColor = (legIndex: number): string =>
  ROUTE_COLORS[legIndex % ROUTE_COLORS.length] as string;

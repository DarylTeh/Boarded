import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { AdditiveBlending, DoubleSide, SphereGeometry, type PerspectiveCamera } from 'three';
import { useThree } from '@react-three/fiber';
import type { RendererInput } from '../shared/contracts';
import { arcPoint, arcTangent, latLonToVector, planeQuaternion, routeColor } from './geometry';
import { planeGeometry } from './plane';
import { activeLegIndex, legProgress, type Timeline } from './timeline';
import { arcTubes, disposeTubes, FULL_DETAIL, LOW_DETAIL, TubeCache, type ArcTubes } from './tubes';

/** Above this many routes, completed ones use less geometry and drop their glow. */
const DETAILED_ROUTES = 40;
const ACTIVE_CACHE = 12;

function ArcMeshes({ tubes, color, order }: { tubes: ArcTubes; color: string; order: number }) {
  return (
    <>
      <mesh geometry={tubes.glow} renderOrder={order}>
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.2}
          depthWrite={false}
          blending={AdditiveBlending}
        />
      </mesh>
      <mesh geometry={tubes.core} renderOrder={order}>
        <meshBasicMaterial color={color} transparent depthWrite={false} />
      </mesh>
    </>
  );
}

/** Routes already flown. Geometry is built once per airport pair and capped by the route plan. */
export function FlownRoutes({ timeline, frame }: { timeline: Timeline; frame: number }) {
  const { routes } = timeline.plan;
  const detailed = routes.length <= DETAILED_ROUTES;
  const built = useMemo(
    () =>
      routes.map((route) => arcTubes(route.from, route.to, detailed ? FULL_DETAIL : LOW_DETAIL)),
    [routes, detailed],
  );
  useEffect(() => () => built.forEach(disposeTubes), [built]);
  const index = activeLegIndex(timeline, frame);
  return routes.map((route, i) => {
    const tubes = built[i];
    if (!tubes) return null;
    const color = routeColor(route.firstLeg);
    return (
      <group key={route.key} visible={route.firstLeg < index}>
        {detailed ? (
          <ArcMeshes tubes={tubes} color={color} order={0} />
        ) : (
          <mesh geometry={tubes.core}>
            <meshBasicMaterial color={color} transparent opacity={0.85} depthWrite={false} />
          </mesh>
        )}
      </group>
    );
  });
}

/** The leg being flown, revealed up to the plane. */
export function ActiveRoute({
  input,
  timeline,
  frame,
}: {
  input: RendererInput;
  timeline: Timeline;
  frame: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const [cache] = useState(() => new TubeCache(ACTIVE_CACHE));
  useEffect(() => () => cache.dispose(), [cache]);
  const index = activeLegIndex(timeline, frame);
  const leg = input.legs[index];
  const scheduled = timeline.legs[index];
  const tubes = leg ? cache.get(`${leg.from.iata}>${leg.to.iata}`, leg.from, leg.to) : null;
  useLayoutEffect(() => {
    if (!tubes || !scheduled) return;
    const segments = Math.round(legProgress(scheduled, frame) * FULL_DETAIL.segments);
    for (const geometry of [tubes.core, tubes.glow]) {
      geometry.setDrawRange(0, segments * FULL_DETAIL.sides * 6);
    }
    invalidate();
  }, [tubes, scheduled, frame, invalidate]);
  return tubes ? <ArcMeshes tubes={tubes} color={routeColor(index)} order={1} /> : null;
}

export function Stops({ timeline, frame }: { timeline: Timeline; frame: number }) {
  const geometry = useMemo(() => new SphereGeometry(1, 16, 12), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const index = activeLegIndex(timeline, frame);
  const scheduled = timeline.legs[index];
  const landed = scheduled ? legProgress(scheduled, frame) >= 1 : false;
  return timeline.plan.stops.map(({ point, legIndex, arrival }) => (
    <mesh
      key={point.iata}
      geometry={geometry}
      position={latLonToVector(point).multiplyScalar(1.004)}
      scale={0.0085}
      visible={legIndex < index || (legIndex === index && (!arrival || landed))}
    >
      <meshBasicMaterial color="#F4F7FC" />
    </mesh>
  ));
}

export function Plane({
  timeline,
  frame,
  camera,
}: {
  timeline: Timeline;
  frame: number;
  camera: Pick<PerspectiveCamera, 'position'>;
}) {
  const geometry = useMemo(() => planeGeometry(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const leg = timeline.legs[activeLegIndex(timeline, frame)];
  if (!leg || frame >= timeline.journeyEnd) return null;
  const t = legProgress(leg, frame);
  const position = arcPoint(leg.arc, t);
  // The far side of the globe hides the plane; depth testing is off to avoid clipping.
  if (position.dot(camera.position) <= 0.9) return null;
  // Both parts are transparent so renderOrder, not the opaque pass, puts them on top.
  return (
    <group
      position={position}
      quaternion={planeQuaternion(position, arcTangent(leg.arc, t))}
      scale={(camera.position.length() - 1) * 0.015}
    >
      <mesh geometry={geometry} scale={1.3} renderOrder={10}>
        <meshBasicMaterial
          color="#050B18"
          side={DoubleSide}
          depthTest={false}
          transparent
          opacity={0.55}
        />
      </mesh>
      <mesh geometry={geometry} renderOrder={11}>
        <meshBasicMaterial color="#FFFFFF" side={DoubleSide} depthTest={false} transparent />
      </mesh>
    </group>
  );
}

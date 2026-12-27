import { useThree } from '@react-three/fiber';
import { ThreeCanvas } from '@remotion/three';
import { useLayoutEffect, useMemo } from 'react';
import { useCurrentFrame } from 'remotion';
import { PerspectiveCamera } from 'three';
import type { RendererInput } from '../shared/contracts';
import { applyPose, cameraPose } from './camera';
import { Globe } from './GlobeScene';
import { ActiveRoute, FlownRoutes, Stops, Vehicle } from './RouteScene';
import type { GlobeData } from './textures';
import type { Timeline } from './timeline';

interface SceneProps {
  input: RendererInput;
  timeline: Timeline;
}

/** Everything that moves is derived from the Remotion frame; there is no animation loop. */
function Journey({ input, timeline }: SceneProps) {
  const frame = useCurrentFrame();
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const invalidate = useThree((state) => state.invalidate);
  const { config } = input;
  const { theme } = config;
  const view = useMemo(
    () => applyPose(new PerspectiveCamera(), cameraPose(timeline, frame, config.fps), config),
    [timeline, frame, config],
  );
  useLayoutEffect(() => {
    // Stops R3F from overwriting the projection when the canvas is measured.
    Object.assign(camera, { manual: true });
    applyPose(camera, cameraPose(timeline, frame, config.fps), config);
    invalidate();
  }, [camera, timeline, frame, config, invalidate]);
  return (
    <>
      <FlownRoutes timeline={timeline} frame={frame} theme={theme} />
      <ActiveRoute input={input} timeline={timeline} frame={frame} />
      <Stops timeline={timeline} frame={frame} color={theme.text} />
      <Vehicle input={input} timeline={timeline} frame={frame} camera={view} />
    </>
  );
}

/** The WebGL layer. The globe data is loaded by the composition before anything is drawn. */
export function GlobeCanvas({ input, timeline, data }: SceneProps & { data: GlobeData }) {
  return (
    <ThreeCanvas
      width={input.config.width}
      height={input.config.height}
      style={{ position: 'absolute' }}
      // flat: no tone mapping, so shader and route colours appear as authored.
      flat
      dpr={1}
      frameloop="demand"
      gl={{ antialias: true, preserveDrawingBuffer: true }}
    >
      <color attach="background" args={[input.config.theme.background]} />
      <Globe data={data} theme={input.config.theme.globe} />
      <Journey input={input} timeline={timeline} />
    </ThreeCanvas>
  );
}

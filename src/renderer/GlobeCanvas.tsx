import { useThree } from '@react-three/fiber';
import { ThreeCanvas } from '@remotion/three';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useCurrentFrame, useDelayRender } from 'remotion';
import { PerspectiveCamera } from 'three';
import type { RendererInput } from '../shared/contracts';
import { loadGlobeData, preloadFlags } from './assets';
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

/** The WebGL layer, mounted once the local globe data and flags are ready. */
export function GlobeCanvas({ input, timeline }: SceneProps) {
  const [data, setData] = useState<GlobeData | null>(null);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender('Loading globe assets'));

  useEffect(() => {
    let live = true;
    const codes = input.legs.flatMap((leg) => [leg.from.countryCode, leg.to.countryCode]);
    Promise.all([loadGlobeData(), preloadFlags(codes)])
      .then(([loaded]) => {
        if (live) setData(loaded);
      })
      .catch((error: unknown) => cancelRender(error));
    return () => {
      live = false;
    };
  }, [input, cancelRender]);

  // ThreeCanvas takes its own delayRender handle in a layout effect, before this releases ours.
  useEffect(() => {
    if (data) continueRender(handle);
  }, [data, handle, continueRender]);

  if (!data) return null;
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

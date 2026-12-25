import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useCurrentFrame, useDelayRender } from 'remotion';
import type { RendererInput } from '../shared/contracts';
import { loadGlobeData, preloadFlags } from './assets';
import { createGlobeStage, type GlobeStage } from './scene';
import type { Timeline } from './timeline';

/** The WebGL layer. Draws exactly once per Remotion frame, with no animation loop of its own. */
export function GlobeCanvas({ input, timeline }: { input: RendererInput; timeline: Timeline }) {
  const frame = useCurrentFrame();
  const host = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<GlobeStage | null>(null);
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender('Loading globe assets'));

  useEffect(() => {
    let live = true;
    let created: GlobeStage | null = null;
    let canvas: HTMLCanvasElement | null = null;
    const codes = input.legs.flatMap((leg) => [leg.from.countryCode, leg.to.countryCode]);
    Promise.all([loadGlobeData(), preloadFlags(codes)])
      .then(([data]) => {
        if (!live || !host.current) return;
        // A fresh canvas per stage: a disposed WebGL context is never reused.
        canvas = document.createElement('canvas');
        canvas.style.cssText = 'width:100%;height:100%;display:block';
        host.current.appendChild(canvas);
        created = createGlobeStage(canvas, input, timeline, data);
        setStage(created);
      })
      .catch((error: unknown) => cancelRender(error));
    return () => {
      live = false;
      created?.dispose();
      canvas?.remove();
      setStage(null);
    };
  }, [input, timeline, cancelRender]);

  useLayoutEffect(() => {
    stage?.draw(frame);
  }, [stage, frame]);

  useEffect(() => {
    if (stage) continueRender(handle);
  }, [stage, handle, continueRender]);

  return <div ref={host} style={{ position: 'absolute', inset: 0 }} />;
}

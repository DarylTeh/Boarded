import 'flag-icons/css/flag-icons.min.css';
import { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, useDelayRender } from 'remotion';
import type { RendererInput } from '../shared/contracts';
import { loadGlobeData, preloadFlags } from './assets';
import { GlobeCanvas } from './GlobeCanvas';
import { Overlay } from './Overlay';
import type { GlobeData } from './textures';
import { createTimeline } from './timeline';

export type TravelVideoProps = { input: RendererInput };

/** Holds the first frame back until the bundled globe data and flags are ready to draw. */
function useAssets(input: RendererInput): GlobeData | null {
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

  return data;
}

/** The one composition shared by the in-app preview, the desktop export and the browser export. */
export function TravelVideo({ input }: TravelVideoProps) {
  const timeline = useMemo(() => createTimeline(input), [input]);
  const data = useAssets(input);
  return (
    <AbsoluteFill style={{ backgroundColor: input.config.theme.background }}>
      {data && (
        <>
          <GlobeCanvas input={input} timeline={timeline} data={data} />
          <Overlay input={input} timeline={timeline} />
        </>
      )}
    </AbsoluteFill>
  );
}

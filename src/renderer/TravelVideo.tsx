import 'flag-icons/css/flag-icons.min.css';
import { useMemo } from 'react';
import { AbsoluteFill } from 'remotion';
import type { RendererInput } from '../shared/contracts';
import { GlobeCanvas } from './GlobeCanvas';
import { Overlay } from './Overlay';
import { createTimeline } from './timeline';

export type TravelVideoProps = { input: RendererInput };

/** The one composition shared by the in-app preview and the MP4 export. */
export function TravelVideo({ input }: TravelVideoProps) {
  const timeline = useMemo(() => createTimeline(input), [input]);
  return (
    <AbsoluteFill style={{ backgroundColor: input.config.theme.background }}>
      <GlobeCanvas input={input} timeline={timeline} />
      <Overlay input={input} timeline={timeline} />
    </AbsoluteFill>
  );
}

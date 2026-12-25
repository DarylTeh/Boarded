import { Composition, registerRoot } from 'remotion';
import { DEFAULT_VIDEO_CONFIG } from '../shared/constants/video';
import type { RendererInput } from '../shared/contracts';
import { COMPOSITION_ID, totalFrames } from './timeline';
import { TravelVideo, type TravelVideoProps } from './TravelVideo';

const emptyInput: RendererInput = {
  config: DEFAULT_VIDEO_CONFIG,
  legs: [],
  totalDistanceKm: 0,
  excludedLegCount: 0,
};

/** Bundle entry for export only. Size, rate and length come from the input config. */
function Root() {
  return (
    <Composition
      id={COMPOSITION_ID}
      component={TravelVideo}
      durationInFrames={totalFrames(DEFAULT_VIDEO_CONFIG)}
      fps={DEFAULT_VIDEO_CONFIG.fps}
      width={DEFAULT_VIDEO_CONFIG.width}
      height={DEFAULT_VIDEO_CONFIG.height}
      defaultProps={{ input: emptyInput } satisfies TravelVideoProps}
      calculateMetadata={({ props }) => ({
        durationInFrames: totalFrames(props.input.config),
        fps: props.input.config.fps,
        width: props.input.config.width,
        height: props.input.config.height,
      })}
    />
  );
}

registerRoot(Root);

import { Player } from '@remotion/player';
import { createElement } from 'react';
import type { AnyZodObject } from 'remotion';
import type { RendererInput } from '../shared/contracts';
import { totalFrames } from './timeline';
import { TravelVideo, type TravelVideoProps } from './TravelVideo';

export function VideoPreview({ input }: { input: RendererInput }) {
  return createElement(Player<AnyZodObject, TravelVideoProps>, {
    component: TravelVideo,
    inputProps: { input },
    durationInFrames: totalFrames(input.config),
    fps: input.config.fps,
    compositionWidth: input.config.width,
    compositionHeight: input.config.height,
    controls: true,
    loop: true,
    style: { width: '100%', aspectRatio: '9 / 16' },
  });
}

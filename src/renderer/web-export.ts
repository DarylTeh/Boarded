import { canRenderMediaOnWeb, renderMediaOnWeb } from '@remotion/web-renderer';
import { RendererInputSchema, type RendererInput } from '../shared/contracts';
import { COMPOSITION_ID, totalFrames } from './timeline';
import { TravelVideo } from './TravelVideo';

export interface WebExportOptions {
  /** 1 keeps the composition size (1080x1920); 2/3 gives 720x1280. */
  scale: number;
  /** Bits per second. */
  videoBitrate: number;
  hardwareAcceleration: 'no-preference' | 'prefer-hardware' | 'prefer-software';
  /** How often the export pauses so the page can repaint: more often is smoother but slower. */
  pageResponsiveness: 'disabled' | 'low' | 'medium' | 'high';
  signal?: AbortSignal;
  onProgress?: (encodedFrames: number, totalFrames: number) => void;
}

export interface WebExportResult {
  blob: Blob;
  frames: number;
  width: number;
  height: number;
}

const output = { container: 'mp4', videoCodec: 'h264', muted: true } as const;

/** Why this browser cannot export, or an empty list when it can. */
export async function webExportProblems(
  input: RendererInput,
  options: Pick<WebExportOptions, 'scale' | 'videoBitrate'>,
): Promise<string[]> {
  const { width, height } = input.config;
  const result = await canRenderMediaOnWeb({ ...output, width, height, ...options });
  return result.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message);
}

/**
 * Encodes the same composition as the preview to an H.264 MP4 inside the page, with no server.
 * The tab must stay visible: browsers throttle background tabs.
 */
export async function exportInBrowser(
  input: RendererInput,
  options: WebExportOptions,
): Promise<WebExportResult> {
  const parsed = RendererInputSchema.parse(input);
  const { width, height, fps } = parsed.config;
  const frames = totalFrames(parsed.config);
  const { getBlob } = await renderMediaOnWeb({
    ...output,
    composition: {
      id: COMPOSITION_ID,
      component: TravelVideo,
      durationInFrames: frames,
      fps,
      width,
      height,
      defaultProps: { input: parsed },
    },
    inputProps: { input: parsed },
    scale: options.scale,
    videoBitrate: options.videoBitrate,
    hardwareAcceleration: options.hardwareAcceleration,
    pageResponsiveness: options.pageResponsiveness,
    outputTarget: 'arraybuffer',
    ...(options.signal ? { signal: options.signal } : {}),
    onProgress: ({ encodedFrames }) => options.onProgress?.(encodedFrames, frames),
  });
  return {
    blob: await getBlob(),
    frames,
    width: Math.round(width * options.scale),
    height: Math.round(height * options.scale),
  };
}

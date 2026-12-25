import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RendererInputSchema,
  type RendererInput,
  type RendererProgress,
} from '../shared/contracts';
import { COMPOSITION_ID, totalFrames } from './timeline';

export type RenderStep = Pick<RendererProgress, 'stage' | 'renderedFrames' | 'totalFrames'>;

/** GPU rendering on the user's own machine. A headless server without a GPU needs another value. */
const chromiumOptions = { gl: 'angle' } as const;

/**
 * Optional path to chrome-headless-shell. Needed on Windows when the project sits so deep that the
 * copy Remotion downloads into node_modules exceeds the 260 character path limit.
 */
const browserExecutable = (): string | null => process.env['BOARDED_BROWSER_EXECUTABLE'] ?? null;

let bundled: Promise<string> | null = null;

function serveUrl(): Promise<string> {
  bundled ??= bundle({
    entryPoint: fileURLToPath(new URL('./entry.tsx', import.meta.url)),
    publicDir: fileURLToPath(new URL('../../public', import.meta.url)),
  }).catch((error: unknown) => {
    bundled = null;
    throw error;
  });
  return bundled;
}

export async function renderVideo(
  input: RendererInput,
  outputPath: string,
  onProgress: (step: RenderStep) => void,
): Promise<void> {
  const parsed = RendererInputSchema.parse(input);
  const frames = totalFrames(parsed.config);
  let renderedFrames = 0;
  const report = (stage: RenderStep['stage']) =>
    onProgress({ stage, renderedFrames, totalFrames: frames });
  try {
    report('bundling');
    const url = await serveUrl();
    const inputProps = { input: parsed };
    const composition = await selectComposition({
      serveUrl: url,
      id: COMPOSITION_ID,
      inputProps,
      chromiumOptions,
      browserExecutable: browserExecutable(),
    });
    const output = resolve(outputPath);
    await mkdir(dirname(output), { recursive: true });
    report('rendering');
    await renderMedia({
      composition,
      serveUrl: url,
      inputProps,
      chromiumOptions,
      browserExecutable: browserExecutable(),
      codec: 'h264',
      colorSpace: 'bt709',
      muted: true,
      outputLocation: output,
      onProgress: (progress) => {
        renderedFrames = progress.renderedFrames;
        report(renderedFrames < frames ? 'rendering' : 'encoding');
      },
    });
    renderedFrames = frames;
    report('done');
  } catch (error) {
    report('failed');
    throw error;
  }
}

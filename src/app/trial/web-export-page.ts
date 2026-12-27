// Trial harness only: lets scripts/web-export-trial.ts drive the in-browser export and time it.
import type { RendererInput } from '../../shared/contracts';
import {
  exportInBrowser,
  webExportProblems,
  type WebExportOptions,
} from '../../renderer/web-export';

type RunOptions = Pick<
  WebExportOptions,
  'scale' | 'videoBitrate' | 'hardwareAcceleration' | 'pageResponsiveness'
>;

interface TrialRun {
  milliseconds: number;
  frames: number;
  width: number;
  height: number;
  bytes: number;
  base64: string;
}

function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  if (!gl) return 'no WebGL2';
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

const trial = {
  gpuName,
  problems: (input: RendererInput, options: RunOptions) => webExportProblems(input, options),
  async run(input: RendererInput, options: RunOptions): Promise<TrialRun> {
    const started = performance.now();
    const { blob, frames, width, height } = await exportInBrowser(input, options);
    const milliseconds = performance.now() - started;
    return { milliseconds, frames, width, height, bytes: blob.size, base64: await toBase64(blob) };
  },
};

export type WebExportTrial = typeof trial;

Object.assign(window, { boardedTrial: trial });
document.body.dataset['ready'] = 'true';

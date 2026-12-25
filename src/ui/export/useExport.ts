import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  RendererInput,
  RendererProgress,
  RenderService,
  Unsubscribe,
} from '../../shared/contracts';
import { safeMessage } from '../errors';
import { showToast, type ToastBus } from '../toast/toast-bus';

const TOAST = 'render';
const FAILED = 'The video could not be rendered.';

export const STAGE_LABEL: Record<RendererProgress['stage'], string> = {
  queued: 'Waiting to start',
  bundling: 'Preparing the scene',
  rendering: 'Rendering frames',
  encoding: 'Encoding MP4',
  done: 'Your video is ready',
  failed: 'Rendering failed',
};

export interface RenderJob {
  input: RendererInput;
  renderId: string | null;
  stage: RendererProgress['stage'];
  ratio: number;
  message: string | null;
}

export function useExport(render: RenderService, bus: ToastBus) {
  const [job, setJob] = useState<RenderJob | null>(null);
  const stop = useRef<Unsubscribe | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    async (input: RendererInput) => {
      stop.current?.();
      stop.current = null;
      const base: RenderJob = { input, renderId: null, stage: 'queued', ratio: 0, message: null };
      setJob(base);
      bus.publish({ action: 'dismiss', taskId: TOAST });
      showToast(bus, TOAST, 'progress', 'Creating video', STAGE_LABEL.queued, 0);
      const fail = (renderId: string | null, message: string) => {
        setJob({ ...base, renderId, stage: 'failed', message });
        showToast(bus, TOAST, 'error', 'Video failed', message);
      };
      try {
        const renderId = await render.start(input);
        setJob({ ...base, renderId });
        stop.current = render.subscribe(renderId, (p) => {
          if (p.stage === 'failed') return fail(renderId, p.error?.message ?? FAILED);
          const ratio = p.stage === 'done' ? 1 : Math.min(1, p.renderedFrames / p.totalFrames);
          setJob({ ...base, renderId, stage: p.stage, ratio });
          if (p.stage === 'done')
            showToast(bus, TOAST, 'success', 'Video ready', 'Download it from the Export step.');
          else showToast(bus, TOAST, 'progress', 'Creating video', STAGE_LABEL[p.stage], ratio);
        });
      } catch (e) {
        fail(null, safeMessage(e, FAILED));
      }
    },
    [render, bus],
  );

  const running = job !== null && job.stage !== 'done' && job.stage !== 'failed';
  const downloadUrl =
    job?.stage === 'done' && job.renderId ? render.downloadUrl(job.renderId) : null;
  return { job, running, downloadUrl, start };
}
export type ExportState = ReturnType<typeof useExport>;

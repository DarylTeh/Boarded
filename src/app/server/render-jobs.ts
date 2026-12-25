import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { RendererInput, RendererProgress, Unsubscribe } from '../../shared/contracts';
import { createEmitter } from '../../shared/events/emitter';

export type RenderFunction = (
  input: RendererInput,
  outputPath: string,
  onProgress: (p: Pick<RendererProgress, 'stage' | 'renderedFrames' | 'totalFrames'>) => void,
) => Promise<void>;

export interface RenderJobs {
  start(input: RendererInput): string;
  subscribe(renderId: string, listener: (p: RendererProgress) => void): Unsubscribe;
  outputPath(renderId: string): string | null;
}

/** Runs one render at a time and replays the latest progress to late subscribers. */
export function createRenderJobs(render: RenderFunction, outDir: string): RenderJobs {
  const jobs = new Map<
    string,
    { latest: RendererProgress; emitter: ReturnType<typeof createEmitter<RendererProgress>> }
  >();
  let tail: Promise<void> = Promise.resolve();

  const update = (id: string, patch: Partial<RendererProgress>) => {
    const job = jobs.get(id);
    if (!job) return;
    job.latest = { ...job.latest, ...patch };
    job.emitter.emit(job.latest);
  };

  return {
    start(input) {
      const renderId = randomUUID();
      const totalFrames = input.config.durationSeconds * input.config.fps;
      jobs.set(renderId, {
        emitter: createEmitter<RendererProgress>(),
        latest: {
          renderId,
          stage: 'queued',
          renderedFrames: 0,
          totalFrames,
          outputPath: null,
          error: null,
        },
      });
      const path = join(outDir, `${renderId}.mp4`);
      tail = tail.then(async () => {
        try {
          mkdirSync(outDir, { recursive: true });
          await render(input, path, (p) => {
            if (p.stage !== 'done') update(renderId, p);
          });
          update(renderId, { stage: 'done', renderedFrames: totalFrames, outputPath: path });
        } catch (error) {
          console.error('render failed:', error instanceof Error ? error.message : 'unknown');
          update(renderId, {
            stage: 'failed',
            error: {
              code: 'RENDER_FAILED',
              message: 'The video could not be rendered',
              retryable: true,
              module: 'renderer',
            },
          });
        }
      });
      return renderId;
    },
    subscribe(renderId, listener) {
      const job = jobs.get(renderId);
      if (!job) {
        // Jobs live in memory: after a restart, tell the client rather than leaving it waiting.
        listener({
          renderId,
          stage: 'failed',
          renderedFrames: 0,
          totalFrames: 1,
          outputPath: null,
          error: {
            code: 'NOT_FOUND',
            message: 'This render is no longer available. Please start it again.',
            retryable: true,
            module: 'app',
          },
        });
        return () => undefined;
      }
      listener(job.latest);
      return job.emitter.subscribe(listener);
    },
    outputPath: (renderId) => jobs.get(renderId)?.latest.outputPath ?? null,
  };
}

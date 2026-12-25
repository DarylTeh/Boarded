import { Clapperboard, Download, RotateCcw } from 'lucide-react';
import type { ComponentType } from 'react';
import type { RendererInput } from '../../shared/contracts';
import { PreviewPanel } from '../components/PreviewPanel';
import { Spinner } from '../components/Spinner';
import { STAGE_LABEL, type ExportState } from './useExport';

interface Props {
  input: RendererInput;
  exporter: ExportState;
  PreviewComponent: ComponentType<{ input: RendererInput }>;
}

export function ExportStep({ input, exporter, PreviewComponent }: Props) {
  const { job, running, downloadUrl, start } = exporter;
  const percent = Math.round((job?.ratio ?? 0) * 100);
  const stale = !!job && !running && JSON.stringify(job.input) !== JSON.stringify(input);
  const empty = input.legs.length === 0;
  const { durationSeconds, fps, width, height } = input.config;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="card flex flex-col gap-4 p-6">
        <h3 className="m-0 text-xl">Export your video</h3>
        <p className="m-0 text-muted">
          {width}×{height} MP4 · {durationSeconds} s · {fps} fps · {input.legs.length} flights ·
          about {Math.round(input.totalDistanceKm).toLocaleString('en-US')} km
        </p>
        <p role="status" data-testid="export-status" className="m-0 text-lg font-semibold">
          {job ? STAGE_LABEL[job.stage] : empty ? 'Nothing to export yet' : 'Ready to create'}
        </p>
        {running && (
          <>
            <div
              role="progressbar"
              aria-label="Render progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-3 overflow-hidden rounded-full bg-white/10"
            >
              <div
                className="h-full bg-linear-to-r from-cyan via-violet to-pink"
                style={{ width: `${percent}%` }}
              />
            </div>
            <Spinner label={`${percent}% complete`} />
          </>
        )}
        {job?.stage === 'failed' && (
          <p role="alert" className="m-0 text-pink">
            {job.message}
          </p>
        )}
        {stale && (
          <p className="m-0 text-sm text-warning">
            Your selection changed since this video was started.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {downloadUrl && (
            <a className="btn btn-primary" href={downloadUrl} download>
              <Download size={16} aria-hidden="true" /> Download MP4
            </a>
          )}
          <button
            type="button"
            className={`btn ${downloadUrl ? '' : 'btn-primary'}`}
            disabled={running || empty}
            onClick={() => void start(input)}
          >
            {job?.stage === 'failed' ? (
              <>
                <RotateCcw size={16} aria-hidden="true" /> Retry
              </>
            ) : (
              <>
                <Clapperboard size={16} aria-hidden="true" />
                {job ? 'Create again' : 'Create video'}
              </>
            )}
          </button>
        </div>
      </div>
      <PreviewPanel input={input} PreviewComponent={PreviewComponent} />
    </div>
  );
}

import type { ComponentType } from 'react';
import type { AirportDirectory, RendererInput } from '../../shared/contracts';
import { PreviewPanel } from '../components/PreviewPanel';
import { ThemePanel } from './ThemePanel';
import { TripList } from './TripList';
import type { VideoSettings } from './useVideoSettings';

function Choice<T extends number>({
  legend,
  name,
  options,
  value,
  unit,
  onChange,
}: ChoiceProps<T>) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1 p-0 text-xs text-muted">{legend}</legend>
      <div className="flex gap-2">
        {options.map((option) => (
          <label
            key={option}
            className={`btn has-focus-visible:outline-2 has-focus-visible:outline-accent ${
              option === value ? 'border-accent text-accent' : ''
            }`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            {option} {unit}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
interface ChoiceProps<T> {
  legend: string;
  name: string;
  options: readonly T[];
  value: T;
  unit: string;
  onChange: (value: T) => void;
}

interface Props {
  airports: AirportDirectory;
  settings: VideoSettings;
  PreviewComponent: ComponentType<{ input: RendererInput }>;
}

export function CustomizeStep({ airports, settings, PreviewComponent }: Props) {
  const { visible, selectable, input, selectedCount } = settings;
  const ids = selectable.map((t) => t.id);
  return (
    <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="card flex flex-wrap gap-x-8 gap-y-4 p-5">
          <Choice
            legend="Video length"
            name="duration"
            options={[15, 30, 60] as const}
            value={settings.durationSeconds}
            unit="s"
            onChange={settings.setDuration}
          />
          <Choice
            legend="Frame rate"
            name="fps"
            options={[30, 60] as const}
            value={settings.fps}
            unit="fps"
            onChange={settings.setFps}
          />
          <div className="flex flex-wrap gap-3">
            <label className="field">
              From date
              <input
                type="date"
                className="input"
                value={settings.from}
                max={settings.to || undefined}
                onChange={(e) => settings.setFrom(e.target.value)}
              />
            </label>
            <label className="field">
              To date
              <input
                type="date"
                className="input"
                value={settings.to}
                min={settings.from || undefined}
                onChange={(e) => settings.setTo(e.target.value)}
              />
            </label>
          </div>
        </div>
        <ThemePanel settings={settings} />
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="m-0 mr-auto">
            <strong>
              {selectedCount} of {selectable.length} trips selected
            </strong>
            <span className="text-muted">
              {' '}
              · about {Math.round(input.totalDistanceKm).toLocaleString('en-US')} km
              {input.excludedLegCount > 0 &&
                ` · ${input.excludedLegCount} ${input.excludedLegCount === 1 ? 'flight' : 'flights'} left out (cancelled, replaced or unknown airport)`}
            </span>
          </p>
          <button type="button" className="btn" onClick={() => settings.setSelected(ids, true)}>
            Select all
          </button>
          <button type="button" className="btn" onClick={() => settings.setSelected(ids, false)}>
            Deselect all
          </button>
        </div>
        {visible.length ? (
          <TripList airports={airports} settings={settings} />
        ) : (
          <p className="card m-0 p-8 text-center text-muted">No trips in this date range.</p>
        )}
      </div>
      <PreviewPanel input={input} PreviewComponent={PreviewComponent} />
    </div>
  );
}

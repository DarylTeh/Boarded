import { Check, X } from 'lucide-react';
import type { LegForm } from './draft';
import type { LegEditorState } from './useLegEditor';

const FIELDS: { key: keyof LegForm; label: string; placeholder: string }[] = [
  { key: 'flightNumber', label: 'Flight number', placeholder: 'SQ123' },
  { key: 'from', label: 'From airport', placeholder: 'SIN' },
  { key: 'to', label: 'To airport', placeholder: 'NRT' },
  { key: 'depDate', label: 'Departure date', placeholder: 'YYYY-MM-DD' },
  { key: 'depTime', label: 'Departure time', placeholder: 'HH:mm' },
  { key: 'arrDate', label: 'Arrival date', placeholder: 'YYYY-MM-DD' },
  { key: 'arrTime', label: 'Arrival time', placeholder: 'HH:mm' },
];

export function LegEditor({ editor }: { editor: LegEditorState }) {
  const editing = editor.editing;
  if (!editing) return null;
  const name = editing.leg ? 'Edit flight' : 'Add flight';
  return (
    <form
      aria-label={name}
      noValidate
      className="card border-accent/50 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        editor.save();
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        editor.cancel();
      }}
    >
      <p className="m-0 mb-3 font-semibold">{name}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FIELDS.map(({ key, label, placeholder }, i) => (
          <label key={key} className="field">
            {label}
            <input
              className="input font-mono"
              value={editing.form[key]}
              placeholder={placeholder}
              autoFocus={i === 0}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={editing.errors[key] ? true : undefined}
              aria-describedby={editing.errors[key] ? `error-${key}` : undefined}
              onChange={(e) => editor.change(key, e.target.value)}
            />
            {editing.errors[key] && (
              <span id={`error-${key}`} role="alert" className="text-danger">
                {editing.errors[key]}
              </span>
            )}
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted">
          Times are local to the airport. Enter saves, Escape cancels.
        </span>
        <button type="button" className="btn" onClick={editor.cancel}>
          <X size={16} aria-hidden="true" /> Cancel
        </button>
        <button type="submit" className="btn btn-primary">
          <Check size={16} aria-hidden="true" /> Save flight
        </button>
      </div>
    </form>
  );
}

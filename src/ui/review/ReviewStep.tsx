import { Plus, Search, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AirportDirectory } from '../../shared/contracts';
import { LoadError } from '../components/LoadError';
import { Spinner } from '../components/Spinner';
import type { HistoryState } from '../state/useHistory';
import { HistoryList } from './HistoryList';
import { LegEditor } from './LegEditor';
import { filterLegs, groupByMonth } from './model';
import type { LegEditorState } from './useLegEditor';

export const SEARCH_DEBOUNCE_MS = 200;

const isField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.closest('input, textarea, select') !== null);

function useUndoShortcut(undo: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z')
        return;
      if (isField(e.target)) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);
}

interface Props {
  history: HistoryState;
  airports: AirportDirectory;
  editor: LegEditorState;
}

export function ReviewStep({ history, airports, editor }: Props) {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [reviewOnly, setReviewOnly] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useUndoShortcut(history.undo);

  const { legs } = history;
  const shown = useMemo(
    () => filterLegs(legs, airports, query, reviewOnly),
    [legs, airports, query, reviewOnly],
  );
  const items = useMemo(() => groupByMonth(shown), [shown]);
  const flagged = useMemo(() => legs.filter((l) => l.needsReview).length, [legs]);
  const editingId = editor.editing?.leg?.id;
  const editorHidden = !!editor.editing && !shown.some((l) => l.id === editingId);

  if (history.loading) return <Spinner label="Loading your flight history" />;

  return (
    <div className="flex flex-col gap-3">
      {history.loadError && <LoadError message={history.loadError} onRetry={history.reload} />}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Search flights</span>
          <Search
            size={16}
            aria-hidden="true"
            className="absolute top-1/2 left-3 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            className="input pl-9"
            placeholder="Search flight, airport, city or month"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={`btn ${reviewOnly ? 'border-warning text-warning' : ''}`}
          aria-pressed={reviewOnly}
          onClick={() => setReviewOnly((v) => !v)}
        >
          <TriangleAlert size={16} aria-hidden="true" /> Needs review ({flagged})
        </button>
        <button type="button" className="btn" disabled={!history.undoLabel} onClick={history.undo}>
          <Undo2 size={16} aria-hidden="true" />
          Undo{history.undoLabel ? ` ${history.undoLabel}` : ''}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          data-add-flight
          onClick={() => editor.open(null)}
        >
          <Plus size={16} aria-hidden="true" /> Add flight
        </button>
      </div>
      <p role="status" className="m-0 text-xs text-muted">
        {shown.length.toLocaleString('en-US')} of {legs.length.toLocaleString('en-US')} flights
        {history.saving ? ' · Saving…' : ''}
      </p>
      {editorHidden && <LegEditor editor={editor} />}
      {items.length ? (
        <HistoryList
          items={items}
          airports={airports}
          editor={editor}
          onDelete={history.remove}
          onReviewed={history.review}
          onStatus={history.setStatus}
        />
      ) : (
        <p className="card m-0 p-8 text-center text-muted">
          {legs.length
            ? 'No flights match this search.'
            : 'No flights yet. Connect an inbox or add a flight by hand.'}
        </p>
      )}
    </div>
  );
}

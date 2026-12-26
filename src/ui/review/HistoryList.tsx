import { useRef } from 'react';
import type { AirportDirectory, FlightLeg, UserStatus } from '../../shared/contracts';
import { useListVirtualizer } from '../components/useListVirtualizer';
import { LegEditor } from './LegEditor';
import { LegRow } from './LegRow';
import type { HistoryItem } from './model';
import type { LegEditorState } from './useLegEditor';

interface Props {
  items: HistoryItem[];
  airports: AirportDirectory;
  editor: LegEditorState;
  onDelete: (leg: FlightLeg) => void;
  onReviewed: (leg: FlightLeg) => void;
  onStatus: (leg: FlightLeg, status: UserStatus | null) => void;
}

export function HistoryList({ items, airports, editor, onDelete, onReviewed, onStatus }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const { rows, totalSize, measure } = useListVirtualizer({
    count: items.length,
    scroller,
    estimateSize: (i) => (items[i]?.kind === 'month' ? 48 : 108),
    getKey: (i) => items[i]?.key ?? i,
  });
  return (
    <div
      ref={scroller}
      data-testid="history-scroll"
      role="region"
      aria-label="Flight history"
      tabIndex={0}
      className="h-[max(13rem,calc(100dvh-21rem))] overflow-y-auto"
    >
      <div className="relative w-full" style={{ height: totalSize }}>
        {rows.map((row) => {
          const item = items[row.index];
          if (!item) return null;
          return (
            <div
              key={row.key}
              data-index={row.index}
              ref={measure}
              className="absolute top-0 left-0 w-full pb-2"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              {item.kind === 'month' ? (
                <h3 className="m-0 flex items-baseline gap-3 px-1 pt-3 pb-1 font-mono text-base">
                  {item.month}
                  <span className="font-sans text-xs font-normal text-muted">
                    {item.count} {item.count === 1 ? 'flight' : 'flights'}
                  </span>
                </h3>
              ) : editor.editing?.leg?.id === item.leg.id ? (
                <LegEditor editor={editor} />
              ) : (
                <LegRow
                  leg={item.leg}
                  airports={airports}
                  onEdit={editor.open}
                  onDelete={onDelete}
                  onReviewed={onReviewed}
                  onStatus={onStatus}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

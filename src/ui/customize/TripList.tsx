import { useRef } from 'react';
import type { AirportDirectory, Trip } from '../../shared/contracts';
import { useListVirtualizer } from '../components/useListVirtualizer';
import { Flag } from '../components/Flag';
import type { VideoSettings } from './useVideoSettings';

function TripRow({ trip, airports, settings }: RowProps) {
  const origin = trip.origin ? airports.find(trip.origin) : null;
  const destination = trip.destination ? airports.find(trip.destination) : null;
  const route = `${trip.origin ?? '???'} to ${trip.destination ?? '???'}`;
  const date = trip.startDate ?? 'Date unknown';
  const flown = settings.flownCounts.get(trip.id) ?? 0;
  return (
    <label
      className={`card flex min-h-14 items-center gap-3 px-4 py-2 ${flown ? '' : 'border-dashed'}`}
    >
      <input
        type="checkbox"
        className="h-5 w-5 flex-none accent-accent"
        aria-label={`Include trip ${route}, ${date}`}
        disabled={!flown}
        checked={flown > 0 && !settings.excluded.has(trip.id)}
        onChange={(e) => settings.setSelected([trip.id], e.target.checked)}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-mono font-semibold">
          <Flag airport={origin} />
          {trip.origin ?? '???'} → {trip.destination ?? '???'}
          <Flag airport={destination} />
        </span>
        <span className="block truncate text-xs text-muted">
          {date} ·{' '}
          {flown
            ? `${flown} ${flown === 1 ? 'flight' : 'flights'}`
            : 'Cancelled or replaced, not in the video'}
          {trip.needsReview && <span className="text-warning"> · needs review</span>}
        </span>
      </span>
      {flown > 0 && (
        <span className="text-right text-xs text-muted">
          {trip.distanceIncomplete ? 'at least ' : ''}
          {Math.round(trip.totalDistanceKm).toLocaleString('en-US')} km
        </span>
      )}
    </label>
  );
}
interface RowProps {
  trip: Trip;
  airports: AirportDirectory;
  settings: VideoSettings;
}

export function TripList({
  airports,
  settings,
}: {
  airports: AirportDirectory;
  settings: VideoSettings;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const trips = settings.visible;
  const { rows, totalSize, measure } = useListVirtualizer({
    count: trips.length,
    scroller,
    estimateSize: () => 66,
    getKey: (i) => trips[i]?.id ?? i,
  });
  return (
    <div
      ref={scroller}
      data-testid="trip-scroll"
      role="group"
      aria-label="Trips"
      className="h-[clamp(13rem,calc(100dvh-16rem),24rem)] overflow-y-auto"
    >
      <div className="relative w-full" style={{ height: totalSize }}>
        {rows.map((row) => {
          const trip = trips[row.index];
          if (!trip) return null;
          return (
            <div
              key={row.key}
              data-index={row.index}
              ref={measure}
              className="absolute top-0 left-0 w-full pb-2"
              style={{ transform: `translateY(${row.start}px)` }}
            >
              <TripRow trip={trip} airports={airports} settings={settings} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

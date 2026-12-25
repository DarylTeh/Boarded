import { useMemo, useState } from 'react';
import type {
  AirportDirectory,
  FlightLeg,
  Trip,
  VideoConfig,
  VideoTheme,
} from '../../shared/contracts';
import { DEFAULT_VIDEO_CONFIG } from '../../shared/constants/video';
import { buildRendererInput, isActiveLeg } from '../../shared/utils/renderer-input';
import { withThemeColor } from '../../shared/utils/video-theme';

/**
 * The config needs both ends, and the video header prints them, so an open end comes from the first
 * or last date actually flown (never past the end the user did set).
 */
function dateRange(trips: Trip[], from: string, to: string): VideoConfig['dateRange'] {
  if (!from && !to) return null;
  const starts = trips.flatMap((t) => t.startDate ?? []).sort();
  const ends = trips.flatMap((t) => [t.startDate, t.endDate].filter((d) => d !== null)).sort();
  const first = starts[0] ?? to;
  const last = ends.at(-1) ?? from;
  return {
    from: from || (first < to ? first : to),
    to: to || (last > from ? last : from),
  };
}

export function useVideoSettings(legs: FlightLeg[], trips: Trip[], airports: AirportDirectory) {
  const [durationSeconds, setDuration] = useState<VideoConfig['durationSeconds']>(
    DEFAULT_VIDEO_CONFIG.durationSeconds,
  );
  const [fps, setFps] = useState<VideoConfig['fps']>(DEFAULT_VIDEO_CONFIG.fps);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [theme, setTheme] = useState<VideoTheme>(DEFAULT_VIDEO_CONFIG.theme);
  /** Deselections are stored, so trips found by a later sync start selected. */
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());

  const sorted = useMemo(
    () =>
      [...trips].sort((a, b) =>
        `${b.startDate ?? ''}|${b.id}`.localeCompare(`${a.startDate ?? ''}|${a.id}`),
      ),
    [trips],
  );
  const visible = useMemo(
    () =>
      sorted.filter(
        (t) =>
          (!from && !to) ||
          (!!t.startDate && (!from || t.startDate >= from) && (!to || t.startDate <= to)),
      ),
    [sorted, from, to],
  );
  /** Flown (not cancelled or replaced) flights per trip. A trip with none cannot be selected. */
  const flownCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const leg of legs.filter(isActiveLeg))
      counts.set(leg.tripId, (counts.get(leg.tripId) ?? 0) + 1);
    return counts;
  }, [legs]);
  const selectable = useMemo(
    () => visible.filter((t) => flownCounts.has(t.id)),
    [visible, flownCounts],
  );
  const input = useMemo(
    () =>
      buildRendererInput(legs, trips, airports, {
        ...DEFAULT_VIDEO_CONFIG,
        durationSeconds,
        fps,
        theme,
        dateRange: dateRange(
          trips.filter((t) => flownCounts.has(t.id)),
          from,
          to,
        ),
        selectedTripIds: selectable.filter((t) => !excluded.has(t.id)).map((t) => t.id),
      }),
    [
      legs,
      trips,
      airports,
      durationSeconds,
      fps,
      theme,
      from,
      to,
      selectable,
      flownCounts,
      excluded,
    ],
  );

  const setSelected = (ids: string[], selected: boolean) =>
    setExcluded((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (selected) next.delete(id);
        else next.add(id);
      }
      return next;
    });

  return {
    durationSeconds,
    setDuration,
    fps,
    setFps,
    from,
    setFrom,
    to,
    setTo,
    theme,
    setTheme,
    setThemeColor: (path: string, color: string) =>
      setTheme((current) => withThemeColor(current, path, color)),
    visible,
    selectable,
    flownCounts,
    excluded,
    setSelected,
    selectedCount: input.config.selectedTripIds.length,
    input,
  };
}
export type VideoSettings = ReturnType<typeof useVideoSettings>;

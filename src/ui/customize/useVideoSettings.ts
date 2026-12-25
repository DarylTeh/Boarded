import { useMemo, useState } from 'react';
import type { AirportDirectory, FlightLeg, Trip, VideoConfig } from '../../shared/contracts';
import { DEFAULT_VIDEO_CONFIG } from '../../shared/constants/video';
import { buildRendererInput } from '../../shared/utils/renderer-input';

const OPEN_FROM = '1900-01-01';
const OPEN_TO = '2999-12-31';

export function useVideoSettings(legs: FlightLeg[], trips: Trip[], airports: AirportDirectory) {
  const [durationSeconds, setDuration] = useState<VideoConfig['durationSeconds']>(
    DEFAULT_VIDEO_CONFIG.durationSeconds,
  );
  const [fps, setFps] = useState<VideoConfig['fps']>(DEFAULT_VIDEO_CONFIG.fps);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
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
  const input = useMemo(
    () =>
      buildRendererInput(legs, trips, airports, {
        ...DEFAULT_VIDEO_CONFIG,
        durationSeconds,
        fps,
        dateRange: from || to ? { from: from || OPEN_FROM, to: to || OPEN_TO } : null,
        selectedTripIds: visible.filter((t) => !excluded.has(t.id)).map((t) => t.id),
      }),
    [legs, trips, airports, durationSeconds, fps, from, to, visible, excluded],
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
    visible,
    excluded,
    setSelected,
    selectedCount: input.config.selectedTripIds.length,
    input,
  };
}
export type VideoSettings = ReturnType<typeof useVideoSettings>;

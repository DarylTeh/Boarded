import type { SafeZone, VideoConfig } from '../contracts';

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;

/** Covers TikTok, Reels and Shorts overlays: top nav, captions, right-hand buttons. */
export const DEFAULT_SAFE_ZONE: SafeZone = { top: 220, right: 180, bottom: 420, left: 60 };

export const ROUTE_COLORS = ['#FF5AA5', '#38D9F5', '#A78BFA', '#FF9D57', '#48E0A4'] as const;

export const DEFAULT_VIDEO_CONFIG: VideoConfig = {
  durationSeconds: 30,
  fps: 30,
  width: VIDEO_WIDTH,
  height: VIDEO_HEIGHT,
  safeZone: DEFAULT_SAFE_ZONE,
  dateRange: null,
  selectedTripIds: [],
};

import { z } from 'zod';
import { AppErrorSchema } from './errors';
import { CountryCodeSchema, IataSchema, IdSchema, LocalDateSchema } from './primitives';

export const DurationSecondsSchema = z.union([z.literal(15), z.literal(30), z.literal(60)]);
export const FpsSchema = z.union([z.literal(30), z.literal(60)]);

/** Pixel margins on the 1080x1920 canvas kept clear of social app overlays. */
export const SafeZoneSchema = z.strictObject({
  top: z.number().int().nonnegative(),
  right: z.number().int().nonnegative(),
  bottom: z.number().int().nonnegative(),
  left: z.number().int().nonnegative(),
});
export type SafeZone = z.infer<typeof SafeZoneSchema>;

export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** How a leg is travelled. Each mode has its own icon and colour in the video. */
export const TransportModeSchema = z.enum(['plane', 'car', 'train', 'bus']);
export type TransportMode = z.infer<typeof TransportModeSchema>;

/** Every colour the video uses. Nothing in the renderer is coloured from anywhere else. */
export const VideoThemeSchema = z.strictObject({
  background: HexColorSchema,
  globe: z.strictObject({
    ocean: HexColorSchema,
    land: HexColorSchema,
    coast: HexColorSchema,
    halo: HexColorSchema,
  }),
  /** Travel lines cycle through these in order. */
  routes: z.array(HexColorSchema).min(1).max(8),
  vehicles: z.strictObject({
    plane: HexColorSchema,
    car: HexColorSchema,
    train: HexColorSchema,
    bus: HexColorSchema,
  }),
  text: HexColorSchema,
  accent: HexColorSchema,
});
export type VideoTheme = z.infer<typeof VideoThemeSchema>;

export const VideoConfigSchema = z.strictObject({
  durationSeconds: DurationSecondsSchema,
  fps: FpsSchema,
  width: z.literal(1080),
  height: z.literal(1920),
  safeZone: SafeZoneSchema,
  dateRange: z.strictObject({ from: LocalDateSchema, to: LocalDateSchema }).nullable(),
  selectedTripIds: z.array(IdSchema),
  theme: VideoThemeSchema,
});
export type VideoConfig = z.infer<typeof VideoConfigSchema>;

export const RenderPointSchema = z.strictObject({
  iata: IataSchema,
  city: z.string(),
  countryCode: CountryCodeSchema,
  latitude: z.number(),
  longitude: z.number(),
});

export const RenderLegSchema = z.strictObject({
  legId: IdSchema,
  tripId: IdSchema,
  from: RenderPointSchema,
  to: RenderPointSchema,
  distanceKm: z.number().nonnegative(),
  mode: TransportModeSchema.default('plane'),
});

export const RendererInputSchema = z.strictObject({
  config: VideoConfigSchema,
  /** Chronological. Cancelled, superseded, deleted and unresolved legs are excluded upstream. */
  legs: z.array(RenderLegSchema),
  totalDistanceKm: z.number().nonnegative(),
  excludedLegCount: z.number().int().nonnegative(),
});
export type RendererInput = z.infer<typeof RendererInputSchema>;

export const RendererProgressSchema = z.strictObject({
  renderId: IdSchema,
  stage: z.enum(['queued', 'bundling', 'rendering', 'encoding', 'done', 'failed']),
  renderedFrames: z.number().int().nonnegative(),
  totalFrames: z.number().int().positive(),
  outputPath: z.string().nullable(),
  error: AppErrorSchema.nullable(),
});
export type RendererProgress = z.infer<typeof RendererProgressSchema>;

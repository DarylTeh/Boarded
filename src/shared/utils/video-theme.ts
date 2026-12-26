import { VideoThemeSchema, type VideoTheme } from '../contracts';
import type { ThemePath } from '../constants/video-theme';

type Node = string | Node[] | { [key: string]: Node };

/** Reads the colour at a path such as "globe.ocean" or "routes.2". */
export function themeColor(theme: VideoTheme, path: ThemePath): string {
  let node: Node | undefined = theme as unknown as Node;
  for (const key of path.split('.')) {
    if (typeof node !== 'object' || node === null) return '#000000';
    node = (node as Record<string, Node>)[key];
  }
  return typeof node === 'string' ? node : '#000000';
}

/** A copy of the theme with one colour changed. An unknown path or bad colour changes nothing. */
export function withThemeColor(theme: VideoTheme, path: ThemePath, color: string): VideoTheme {
  const copy = structuredClone(theme) as unknown as Record<string, Node>;
  const keys = path.split('.');
  const last = keys.pop();
  let node: Node | undefined = copy;
  for (const key of keys) {
    if (typeof node !== 'object' || node === null) return theme;
    node = (node as Record<string, Node>)[key];
  }
  if (!last || typeof node !== 'object' || node === null) return theme;
  if (typeof (node as Record<string, Node>)[last] !== 'string') return theme;
  (node as Record<string, Node>)[last] = color;
  const checked = VideoThemeSchema.safeParse(copy);
  return checked.success ? checked.data : theme;
}

/** "#RRGGBB" as a CSS colour with the given opacity. */
export function withAlpha(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

/** Travel lines cycle through the theme's line colours. */
export const routeColorOf = (theme: VideoTheme, legIndex: number): string =>
  theme.routes[legIndex % theme.routes.length] ?? theme.accent;

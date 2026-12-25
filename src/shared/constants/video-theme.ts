import type { TransportMode, VideoTheme } from '../contracts';

/** Light, editorial: the look of the app itself. */
export const PAPER_THEME: VideoTheme = {
  background: '#FAF7F2',
  globe: { ocean: '#DFE8F3', land: '#FBF8F2', coast: '#3D6FB0', halo: '#9DB7D8' },
  routes: ['#3D6FB0', '#B8674A', '#1F3F6B', '#5E8C74', '#7FA3D4'],
  vehicles: { plane: '#22262B', car: '#B8674A', train: '#5E8C74', bus: '#1F3F6B' },
  text: '#22262B',
  accent: '#3D6FB0',
};

/** Dark globe with bright lines. */
export const NIGHT_THEME: VideoTheme = {
  background: '#050B18',
  globe: { ocean: '#071430', land: '#17335A', coast: '#5ABEE1', halo: '#38D9F5' },
  routes: ['#FF5AA5', '#38D9F5', '#A78BFA', '#FF9D57', '#48E0A4'],
  vehicles: { plane: '#FFFFFF', car: '#FF9D57', train: '#48E0A4', bus: '#A78BFA' },
  text: '#F4F7FC',
  accent: '#38D9F5',
};

export const DEFAULT_VIDEO_THEME = PAPER_THEME;

export const THEME_PRESETS: { id: string; label: string; theme: VideoTheme }[] = [
  { id: 'paper', label: 'Paper', theme: PAPER_THEME },
  { id: 'night', label: 'Night', theme: NIGHT_THEME },
];

export const TRANSPORT_MODES: { mode: TransportMode; label: string }[] = [
  { mode: 'plane', label: 'Plane' },
  { mode: 'car', label: 'Car' },
  { mode: 'train', label: 'Train' },
  { mode: 'bus', label: 'Bus' },
];

/** A colour's place in the theme, such as "globe.ocean" or "routes.2". */
export type ThemePath = string;

export interface ThemeField {
  path: ThemePath;
  label: string;
}

/**
 * The colour pickers shown to the user, in order. To expose a new colour, add it to
 * VideoThemeSchema, to the presets above, and to this list; the UI and renderer follow.
 */
export function themeGroups(theme: VideoTheme): { title: string; fields: ThemeField[] }[] {
  return [
    {
      title: 'Globe',
      fields: [
        { path: 'background', label: 'Background' },
        { path: 'globe.ocean', label: 'Ocean' },
        { path: 'globe.land', label: 'Land' },
        { path: 'globe.coast', label: 'Coastlines and cities' },
        { path: 'globe.halo', label: 'Glow' },
      ],
    },
    {
      title: 'Travel lines',
      fields: theme.routes.map((_, i) => ({ path: `routes.${i}`, label: `Line ${i + 1}` })),
    },
    {
      title: 'Icons',
      fields: TRANSPORT_MODES.map(({ mode, label }) => ({ path: `vehicles.${mode}`, label })),
    },
    {
      title: 'Text',
      fields: [
        { path: 'text', label: 'Text and stops' },
        { path: 'accent', label: 'Highlights' },
      ],
    },
  ];
}

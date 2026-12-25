import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { vehicleGeometry } from '../../../src/renderer/vehicles';
import {
  DEFAULT_VIDEO_THEME,
  THEME_PRESETS,
  themeGroups,
  TRANSPORT_MODES,
} from '../../../src/shared/constants/video-theme';
import { RendererInputSchema, VideoThemeSchema } from '../../../src/shared/contracts';
import {
  routeColorOf,
  themeColor,
  withAlpha,
  withThemeColor,
} from '../../../src/shared/utils/video-theme';
import { makeInput } from './fixtures';

const fields = themeGroups(DEFAULT_VIDEO_THEME).flatMap((g) => g.fields);

describe('video theme', () => {
  it('has valid presets', () => {
    for (const { theme } of THEME_PRESETS) expect(VideoThemeSchema.parse(theme)).toEqual(theme);
  });

  it('offers a picker for every colour in the theme, and each one changes only its colour', () => {
    const count = (node: unknown): number =>
      typeof node === 'string'
        ? 1
        : Object.values(node as object).reduce((n, v) => n + count(v), 0);
    expect(fields).toHaveLength(count(DEFAULT_VIDEO_THEME));
    for (const { path } of fields) {
      const changed = withThemeColor(DEFAULT_VIDEO_THEME, path, '#123456');
      expect(themeColor(changed, path)).toBe('#123456');
      const others = fields.filter((f) => f.path !== path);
      for (const other of others)
        expect(themeColor(changed, other.path)).toBe(themeColor(DEFAULT_VIDEO_THEME, other.path));
    }
    expect(themeColor(DEFAULT_VIDEO_THEME, 'globe.ocean')).toBe(DEFAULT_VIDEO_THEME.globe.ocean);
  });

  it('ignores an unknown path or a value that is not a colour', () => {
    expect(withThemeColor(DEFAULT_VIDEO_THEME, 'globe.sky', '#123456')).toBe(DEFAULT_VIDEO_THEME);
    expect(withThemeColor(DEFAULT_VIDEO_THEME, 'globe', '#123456')).toBe(DEFAULT_VIDEO_THEME);
    expect(withThemeColor(DEFAULT_VIDEO_THEME, 'text', 'red')).toBe(DEFAULT_VIDEO_THEME);
    expect(withThemeColor(DEFAULT_VIDEO_THEME, 'text', '#123456')).not.toBe(DEFAULT_VIDEO_THEME);
  });

  it('cycles the travel line colours in order', () => {
    const { routes } = DEFAULT_VIDEO_THEME;
    expect(routes.map((_, i) => routeColorOf(DEFAULT_VIDEO_THEME, i))).toEqual(routes);
    expect(routeColorOf(DEFAULT_VIDEO_THEME, routes.length)).toBe(routes[0]);
  });

  it('turns a colour into a translucent one', () => {
    expect(withAlpha('#3D6FB0', 0.5)).toBe('rgba(61, 111, 176, 0.5)');
  });

  it('travels a leg by plane unless it says otherwise, and rejects a bad colour', () => {
    const input = makeInput(['SIN', 'NRT']);
    const bare: Record<string, unknown> = { ...input.legs[0] };
    delete bare['mode'];
    expect(RendererInputSchema.parse({ ...input, legs: [bare] }).legs[0]?.mode).toBe('plane');
    const theme = { ...input.config.theme, text: 'blue' };
    expect(
      RendererInputSchema.safeParse({ ...input, config: { ...input.config, theme } }).success,
    ).toBe(false);
  });
});

describe('icons', () => {
  it('has a symmetric shape and a colour for every way of travelling', () => {
    for (const { mode } of TRANSPORT_MODES) {
      const geometry = vehicleGeometry(mode);
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      expect(box?.max.x).toBeCloseTo(-(box?.min.x ?? 0), 5);
      expect(box?.max.z).toBeCloseTo(1, 5);
      expect(DEFAULT_VIDEO_THEME.vehicles[mode]).toMatch(/^#/);
      geometry.dispose();
    }
  });
});

describe('the renderer', () => {
  it('takes every colour from the theme: no colour is written into its code', () => {
    const dir = new URL('../../../src/renderer/', import.meta.url);
    // The surface mask uses pure channel values, which are data for the shader, not colours.
    const allowed = /'#000'|'#f00'|rgba\(0,255,0|rgba\(0,0,0|rgba\(255,\$\{/;
    const offenders = readdirSync(dir).flatMap((file) =>
      readFileSync(new URL(file, dir), 'utf8')
        .split('\n')
        .filter((line) => /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(line) && !allowed.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});

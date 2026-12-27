import { staticFile } from 'remotion';
import { z } from 'zod';
import type { GlobeData } from './textures';

const LandSchema = z.array(z.array(z.number()));
const LightsSchema = z.array(z.number());

async function loadJson(path: string): Promise<unknown> {
  const response = await fetch(staticFile(path));
  if (!response.ok) throw new Error(`Missing local asset ${path}`);
  return response.json();
}

let globe: Promise<GlobeData> | null = null;

/** Bundled files under public/globe, parsed once. */
export function loadGlobeData(): Promise<GlobeData> {
  globe ??= Promise.all([loadJson('globe/land.json'), loadJson('globe/lights.json')])
    .then(([land, lights]) => ({
      land: LandSchema.parse(land),
      lights: LightsSchema.parse(lights),
    }))
    .catch((error: unknown) => {
      globe = null;
      throw error;
    });
  return globe;
}

const flagClass = (countryCode: string): string => `fi fi-${countryCode.toLowerCase()}`;

/** Flags are drawn twice the size they are shown, so they stay sharp. */
const FLAG = { width: 88, height: 66 } as const;

const flags = new Map<string, string>();

/** A PNG of the country's flag, once preloadFlags has run; null when there is no bundled flag. */
export const flagImage = (countryCode: string): string | null =>
  flags.get(countryCode.toLowerCase()) ?? null;

/** Where the bundled flag-icons stylesheet keeps this country's SVG. */
function flagUrl(countryCode: string): string | null {
  const probe = document.createElement('span');
  probe.className = flagClass(countryCode);
  document.body.appendChild(probe);
  // Anchored at both ends: an inlined SVG can itself contain "url(...)".
  const url = /^url\((["']?)(.*)\1\)$/s.exec(getComputedStyle(probe).backgroundImage)?.[2];
  probe.remove();
  return url ?? null;
}

/**
 * The in-browser exporter can only draw raster images, and browsers disagree about drawing an SVG
 * that has no size of its own, so each flag is given a size and turned into a PNG once.
 */
async function rasterise(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Missing flag image');
  const svg = (await response.text()).replace(
    /<svg\b/,
    `<svg width="${FLAG.width}" height="${FLAG.height}" preserveAspectRatio="xMidYMid slice"`,
  );
  const source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = FLAG.width;
    canvas.height = FLAG.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas');
    context.drawImage(image, 0, 0, FLAG.width, FLAG.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(source);
  }
}

/** Prepares the bundled flag images before the first captured frame. */
export async function preloadFlags(countryCodes: readonly string[]): Promise<void> {
  const codes = [...new Set(countryCodes.map((code) => code.toLowerCase()))];
  await Promise.all(
    codes.map(async (code) => {
      if (flags.has(code)) return;
      const url = flagUrl(code);
      if (!url) return;
      // A country without a bundled flag leaves an empty box rather than failing the video.
      await rasterise(url)
        .then((png) => flags.set(code, png))
        .catch(() => undefined);
    }),
  );
}

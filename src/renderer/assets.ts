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

export const flagClass = (countryCode: string): string => `fi fi-${countryCode.toLowerCase()}`;

/** Decodes the bundled flag images before the first captured frame. */
export async function preloadFlags(countryCodes: readonly string[]): Promise<void> {
  await Promise.all(
    [...new Set(countryCodes)].map(async (code) => {
      const probe = document.createElement('span');
      probe.className = flagClass(code);
      document.body.appendChild(probe);
      const url = /url\("?(.*?)"?\)/.exec(getComputedStyle(probe).backgroundImage)?.[1];
      probe.remove();
      if (!url) return;
      const image = new Image();
      image.src = url;
      // A country without a bundled flag leaves an empty box rather than failing the video.
      await image.decode().catch(() => undefined);
    }),
  );
}

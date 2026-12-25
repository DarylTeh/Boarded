export const TEXTURE_SEED = 20261225;

/** mulberry32: small seeded generator, so textures are identical on every run. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GlobeData {
  land: number[][];
  lights: number[];
}

const WIDTH = 4096;
const HEIGHT = 2048;
const px = (lon: number) => ((lon + 180) / 360) * WIDTH;
const py = (lat: number) => ((90 - lat) / 180) * HEIGHT;

function context(width = WIDTH, height = HEIGHT): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  return ctx;
}

/** Fine grain only: larger shapes read as blotches when the camera is close. */
function noiseTile(): HTMLCanvasElement {
  const ctx = context(512, 512);
  const random = seededRandom(TEXTURE_SEED);
  for (let i = 0; i < 6000; i++) {
    // Slightly less "land" in places, so the land colour gets a faint paper grain.
    ctx.fillStyle = `rgba(0,0,0,${0.03 + random() * 0.05})`;
    ctx.fillRect(random() * 510, random() * 510, 1 + random() * 3, 1 + random() * 3);
  }
  return ctx.canvas;
}

/**
 * A mask, not a picture: red is land, green is coastlines and the grid. The shader colours it
 * from the theme, so the texture is drawn once whatever colours the user picks.
 */
function drawSurface(land: number[][]): HTMLCanvasElement {
  const ctx = context();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const shape = new Path2D();
  for (const ring of land) {
    for (let i = 0; i < ring.length; i += 2) {
      const x = px(ring[i] as number);
      const y = py(ring[i + 1] as number);
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
  }
  ctx.fillStyle = '#f00';
  ctx.fill(shape, 'evenodd');
  const grain = ctx.createPattern(noiseTile(), 'repeat');
  if (grain) {
    ctx.fillStyle = grain;
    ctx.fill(shape, 'evenodd');
  }
  // "lighter" adds green without removing the red underneath.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(0,255,0,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke(shape);
  ctx.strokeStyle = 'rgba(0,255,0,0.1)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let lon = -180; lon <= 180; lon += 30) {
    ctx.moveTo(px(lon), 0);
    ctx.lineTo(px(lon), HEIGHT);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.moveTo(0, py(lat));
    ctx.lineTo(WIDTH, py(lat));
  }
  ctx.stroke();
  return ctx.canvas;
}

function drawLights(lights: number[]): HTMLCanvasElement {
  const ctx = context();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalCompositeOperation = 'lighter';
  const random = seededRandom(TEXTURE_SEED + 1);
  for (let i = 0; i < lights.length; i += 2) {
    const x = px(lights[i] as number);
    const y = py(lights[i + 1] as number);
    for (let k = 0; k < 9; k++) {
      const spread = k === 0 ? 0 : 3 + random() * 16;
      const turn = random() * Math.PI * 2;
      const size = k === 0 ? 2.4 : 0.8 + random() * 1.2;
      ctx.fillStyle = `rgba(255,${190 + Math.floor(random() * 40)},120,${k === 0 ? 0.55 : 0.28})`;
      ctx.fillRect(x + Math.cos(turn) * spread, y + Math.sin(turn) * spread, size, size);
    }
  }
  return ctx.canvas;
}

let cached: { surface: HTMLCanvasElement; lights: HTMLCanvasElement } | null = null;

export function globeCanvases(data: GlobeData): NonNullable<typeof cached> {
  cached ??= { surface: drawSurface(data.land), lights: drawLights(data.lights) };
  return cached;
}

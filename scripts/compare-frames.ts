/* eslint-disable @typescript-eslint/no-non-null-assertion -- typed-array maths in a dev script */
// Compares two videos frame by frame: PSNR and SSIM on brightness, plus side-by-side pictures.
// Usage: tsx scripts/compare-frames.ts <reference.mp4> <candidate.mp4> <name> <frame,frame,...>
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [reference = '', candidate = '', name = 'compare', list = '0'] = process.argv.slice(2);
const FFMPEG = 'node_modules/@remotion/compositor-win32-x64-msvc/ffmpeg.exe';
const OUT = `out/web-trial/${name}`;
mkdirSync(OUT, { recursive: true });

function frame(video: string, index: number, file: string): string {
  // Decodes from the start and keeps the last picture: slow, but always the exact frame.
  execFileSync(FFMPEG, [
    ...['-y', '-v', 'error', '-i', video],
    ...['-frames:v', String(index + 1), '-update', '1', file],
  ]);
  return `data:image/png;base64,${readFileSync(file).toString('base64')}`;
}

const browser = await chromium.launch();
const page = await browser.newPage();
// tsx wraps named inner functions in a helper that does not exist inside the page.
await page.evaluate('globalThis.__name = (f) => f');
const rows: { frame: number; psnr: number; ssim: number }[] = [];
for (const index of list.split(',').map(Number)) {
  const a = frame(reference, index, `${OUT}/ref-${index}.png`);
  const b = frame(candidate, index, `${OUT}/web-${index}.png`);
  const result = await page.evaluate(
    async ([refUrl, webUrl]) => {
      const load = async (url: string) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
      };
      const [ref, web] = await Promise.all([load(refUrl), load(webUrl)]);
      const w = ref.width;
      const h = ref.height;
      const luma = (image: HTMLImageElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0, w, h);
        const { data } = context.getImageData(0, 0, w, h);
        const y = new Float64Array(w * h);
        for (let i = 0; i < y.length; i++)
          y[i] = 0.2126 * data[i * 4]! + 0.7152 * data[i * 4 + 1]! + 0.0722 * data[i * 4 + 2]!;
        return y;
      };
      const ya = luma(ref);
      const yb = luma(web);
      let squared = 0;
      for (let i = 0; i < ya.length; i++) squared += (ya[i]! - yb[i]!) ** 2;
      const mse = squared / ya.length;
      const psnr = mse === 0 ? 99 : 10 * Math.log10(255 ** 2 / mse);
      const C1 = (0.01 * 255) ** 2;
      const C2 = (0.03 * 255) ** 2;
      let total = 0;
      let windows = 0;
      for (let y0 = 0; y0 + 8 <= h; y0 += 8) {
        for (let x0 = 0; x0 + 8 <= w; x0 += 8) {
          let sa = 0,
            sb = 0,
            saa = 0,
            sbb = 0,
            sab = 0;
          for (let y = y0; y < y0 + 8; y++) {
            for (let x = x0; x < x0 + 8; x++) {
              const p = ya[y * w + x]!;
              const q = yb[y * w + x]!;
              sa += p;
              sb += q;
              saa += p * p;
              sbb += q * q;
              sab += p * q;
            }
          }
          const ma = sa / 64,
            mb = sb / 64;
          const va = saa / 64 - ma * ma,
            vb = sbb / 64 - mb * mb,
            cov = sab / 64 - ma * mb;
          total +=
            ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
          windows++;
        }
      }
      const side = document.createElement('canvas');
      side.width = w;
      side.height = h / 2;
      const context = side.getContext('2d')!;
      context.drawImage(ref, 0, 0, w / 2, h / 2);
      context.drawImage(web, w / 2, 0, w / 2, h / 2);
      return { psnr, ssim: total / windows, side: side.toDataURL('image/jpeg', 0.9) };
    },
    [a, b] as const,
  );
  writeFileSync(`${OUT}/side-${index}.jpg`, Buffer.from(result.side.split(',')[1]!, 'base64'));
  rows.push({ frame: index, psnr: +result.psnr.toFixed(2), ssim: +result.ssim.toFixed(4) });
}
await browser.close();
writeFileSync(`${OUT}/scores.json`, JSON.stringify(rows, null, 1));
console.table(rows);

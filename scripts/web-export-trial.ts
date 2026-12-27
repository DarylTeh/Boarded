// Times the in-browser export in a real browser and saves the MP4.
// Usage: tsx scripts/web-export-trial.ts <chrome|msedge|firefox|webkit> <seconds> <fps> <scale>
//        <bitrate> [cpuThrottle=1] [accel=no-preference] [headed|headless=headed] [responsiveness=medium]
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { chromium, firefox, webkit, type Browser } from '@playwright/test';
import { createServer } from 'vite';
import type { WebExportTrial } from '../src/app/trial/web-export-page';
import { mockInput } from './mock-input';

const [
  browserName = 'chrome',
  seconds = '30',
  fps = '30',
  scale = '1',
  bitrate = '8000000',
  throttle = '1',
  accel = 'no-preference',
  mode = 'headed',
  responsiveness = 'medium',
] = process.argv.slice(2);
const PORT = 5199;
const OUT = 'out/web-trial';
// Stops the browser slowing a window that is not in front; a real user keeps the tab visible.
const keepAwake = [
  '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
];

async function launch(): Promise<Browser> {
  const headless = mode === 'headless';
  if (browserName === 'firefox') return firefox.launch({ headless });
  if (browserName === 'webkit') return webkit.launch({ headless });
  return chromium.launch({ channel: browserName, headless, args: keepAwake });
}

const input = await mockInput(Number(seconds), Number(fps));
const options = {
  scale: Number(scale),
  videoBitrate: Number(bitrate),
  hardwareAcceleration: accel as 'no-preference' | 'prefer-hardware' | 'prefer-software',
  pageResponsiveness: responsiveness as 'disabled' | 'low' | 'medium' | 'high',
};
const server = await createServer({ server: { port: PORT, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await launch();
const label = `${browserName}-${seconds}s-${fps}fps-x${Number(scale).toFixed(2)}-${Number(bitrate) / 1e6}mbps-cpu${throttle}-${accel}-${responsiveness}`;
const record: Record<string, unknown> = {
  label,
  browser: browserName,
  version: browser.version(),
  seconds: Number(seconds),
  fps: Number(fps),
  ...options,
  cpuThrottle: Number(throttle),
  mode,
};
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const messages: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') messages.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => messages.push(`pageerror: ${e.message.slice(0, 300)}`));
  await page.goto(`http://127.0.0.1:${PORT}/trial/web-export.html`, { timeout: 180_000 });
  await page.waitForSelector('body[data-ready="true"]', { timeout: 120_000 });
  if (Number(throttle) > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
  }
  type Trial = { boardedTrial: WebExportTrial };
  record['gpu'] = await page.evaluate(() => (window as unknown as Trial).boardedTrial.gpuName());
  record['problems'] = await page.evaluate(
    ([i, o]) => (window as unknown as Trial).boardedTrial.problems(i, o),
    [input, options] as const,
  );
  const run = await page.evaluate(([i, o]) => (window as unknown as Trial).boardedTrial.run(i, o), [
    input,
    options,
  ] as const);
  const { base64, ...numbers } = run;
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${label}.mp4`, Buffer.from(base64, 'base64'));
  Object.assign(record, numbers, {
    exportSeconds: +(run.milliseconds / 1000).toFixed(1),
    framesPerSecond: +(run.frames / (run.milliseconds / 1000)).toFixed(1),
    megabytes: +(run.bytes / 1e6).toFixed(2),
    messages: [...new Set(messages)].slice(0, 8),
  });
} catch (error) {
  record['failed'] = String(error).slice(0, 600);
} finally {
  await browser.close();
  await server.close();
}
appendFileSync(`${OUT}/results.jsonl`, `${JSON.stringify(record)}\n`);
console.log(JSON.stringify(record, null, 1));
process.exit(0);

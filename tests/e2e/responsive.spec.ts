import { expect, test, type Page } from '@playwright/test';

/** Phone, tablet and computer screens, each held both ways. */
const SCREENS = [
  { name: 'phone-portrait', width: 390, height: 844 },
  { name: 'phone-landscape', width: 844, height: 390 },
  { name: 'small-phone-portrait', width: 360, height: 640 },
  { name: 'small-phone-landscape', width: 640, height: 360 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 },
] as const;

const STEPS = ['Connect', 'Review', 'Customize', 'Export'] as const;

/** Layout facts measured in the page: anything listed is a defect. */
async function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const { innerWidth, innerHeight } = window;
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1)
      found.push(`page scrolls sideways (${root.scrollWidth} > ${innerWidth})`);
    const name = (el: Element) =>
      (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName).trim().slice(0, 40);
    const shown = (el: Element) => {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      return (
        style.visibility !== 'hidden' && style.display !== 'none' && box.width > 1 && box.height > 1
      );
    };
    const controls = 'button, a[href], select, input:not(.sr-only), summary';
    for (const el of document.querySelectorAll(controls)) {
      // The video player's own controls are not ours to size.
      if (!shown(el) || el.closest('[aria-label="Video preview"]')) continue;
      const box = el.getBoundingClientRect();
      if (box.left < -1 || box.right > innerWidth + 1)
        found.push(
          `"${name(el)}" is cut off at the side (${Math.round(box.left)}..${Math.round(box.right)})`,
        );
      const touch = el.matches('button, a[href], summary, select');
      if (touch && innerWidth < 1024 && (box.height < 40 || box.width < 40))
        found.push(
          `"${name(el)}" is too small to tap (${Math.round(box.width)}x${Math.round(box.height)})`,
        );
    }
    for (const el of document.querySelectorAll('h1, h2, h3, p, label, legend, span')) {
      if (!shown(el) || el.closest('.sr-only')) continue;
      if (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow === 'visible') {
        const box = el.getBoundingClientRect();
        if (box.right > innerWidth + 1) found.push(`text "${name(el)}" runs off the screen`);
      }
    }
    // Text shortened with "…" hides information: dates, times, codes and labels must show whole.
    for (const el of document.querySelectorAll('main *')) {
      if (!shown(el) || el.children.length > 0 || el.closest('[aria-label="Video preview"]'))
        continue;
      const style = getComputedStyle(el);
      const clipped = style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
      if (clipped) found.push(`text "${name(el)}" is cut short with an ellipsis`);
    }
    const header = document.querySelector('header');
    if (header && header.getBoundingClientRect().height > innerHeight * 0.3)
      found.push(
        `header takes ${Math.round(header.getBoundingClientRect().height)}px of ${innerHeight}px`,
      );
    for (const id of ['history-scroll', 'trip-scroll']) {
      const list = document.querySelector(`[data-testid="${id}"]`);
      if (!list) continue;
      const height = list.getBoundingClientRect().height;
      const room = innerHeight - (header?.getBoundingClientRect().height ?? 0);
      if (height > room)
        found.push(
          `${id} (${Math.round(height)}px) is taller than the space below the header (${Math.round(room)}px)`,
        );
      if (height < 160) found.push(`${id} is only ${Math.round(height)}px tall`);
    }
    const preview = document.querySelector('[aria-label="Video preview"] .card');
    if (preview) {
      const box = preview.getBoundingClientRect();
      const room = innerHeight - (header?.getBoundingClientRect().height ?? 0);
      if (box.height > room + 1)
        found.push(
          `video preview (${Math.round(box.height)}px) does not fit below the header (${Math.round(room)}px)`,
        );
      const ratio = box.width / box.height;
      if (Math.abs(ratio - 9 / 16) > 0.02)
        found.push(`video preview is not 9:16 (${ratio.toFixed(3)})`);
    }
    return found;
  });
}

for (const screen of SCREENS) {
  test(`layout holds on ${screen.name} (${screen.width}x${screen.height})`, async ({ page }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Use demo inbox' })).toBeVisible();
    // Earlier screens in this run may already have connected the demo inbox.
    const rows = page.getByTestId('account-row');
    await expect(rows.or(page.getByText('No inbox connected yet.')).first()).toBeVisible();
    if ((await rows.count()) === 0) {
      await page.getByRole('button', { name: 'Use demo inbox' }).click();
      await expect(rows).toHaveCount(1);
    }
    const progress = page.getByRole('navigation', { name: 'Progress' });
    const all: string[] = [];
    for (const step of STEPS) {
      await progress.getByRole('button', { name: step }).click();
      if (step === 'Review') await expect(page.getByTestId('flight-row').first()).toBeVisible();
      if (step === 'Customize') {
        await page.getByRole('button', { name: 'Select all', exact: true }).click();
        await expect(page.getByRole('region', { name: 'Video preview' })).toBeVisible();
      }
      // Toasts cover controls for a few seconds; they are not part of the layout under test.
      await page.waitForTimeout(400);
      for (const issue of await problems(page)) all.push(`${step}: ${issue}`);
      // The step's way forward must be reachable.
      const forward = step === 'Export' ? 'Create video' : /^Continue to/;
      await page.getByRole('button', { name: forward }).scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: forward })).toBeInViewport();
      await page.screenshot({ path: `test-results/responsive/${screen.name}-${step}.png` });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: `test-results/responsive/${screen.name}-${step}-top.png` });
    }
    expect(all).toEqual([]);
  });
}

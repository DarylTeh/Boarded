import { statSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('demo inbox to downloaded MP4', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');

  const demo = page.getByRole('button', { name: 'Use demo inbox' });
  await demo.click();
  await expect(page.getByTestId('account-row')).toHaveCount(1);
  await demo.click();
  await expect(page.getByTestId('account-row')).toHaveCount(2);

  const progress = page.getByRole('navigation', { name: 'Progress' });
  await progress.getByRole('button', { name: 'Review' }).click();
  await expect(page.getByRole('button', { name: /^Edit EK353 SIN to DXB/ })).toBeVisible();
  // A status read from an email waits for the user: confirm one, correct another.
  const ticks = page.getByRole('button', { name: /^Mark .* as reviewed$/ });
  const waiting = await ticks.count();
  expect(waiting).toBeGreaterThan(1);
  await ticks.first().click();
  await expect(ticks).toHaveCount(waiting - 1);
  const cancelled = page.locator(
    'select[aria-label^="Status of"]:has(option[value="cancelled"]:checked)',
  );
  const before = await cancelled.count();
  expect(before).toBeGreaterThan(0);
  await cancelled.first().selectOption('confirmed');
  await expect(cancelled).toHaveCount(before - 1);
  await page.screenshot({ path: 'test-results/review.png' });

  await progress.getByRole('button', { name: 'Customize' }).click();
  await page.getByText('15 s', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '15 s' })).toBeChecked();
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Video preview' })).toBeVisible();
  // The exported video uses the colours picked here.
  await page.getByRole('radio', { name: 'Night' }).click();
  await page.getByLabel('Line 1').fill('#d1495b');
  await expect(page.getByText('Custom colours')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'test-results/customize.png' });

  await progress.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('button', { name: 'Create video' }).click();
  const link = page.getByRole('link', { name: 'Download MP4' });
  await expect(link).toBeVisible({ timeout: 480_000 });
  const download = page.waitForEvent('download');
  await link.click();
  const file = await (await download).path();
  expect(statSync(file).size).toBeGreaterThan(500_000);
  await page.screenshot({ path: 'test-results/export.png' });
  expect(errors).toEqual([]);
});

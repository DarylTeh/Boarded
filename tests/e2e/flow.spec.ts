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
  await page.screenshot({ path: 'test-results/review.png' });

  await progress.getByRole('button', { name: 'Customize' }).click();
  await page.getByText('15 s', { exact: true }).click();
  await expect(page.getByRole('radio', { name: '15 s' })).toBeChecked();
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Video preview' })).toBeVisible();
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

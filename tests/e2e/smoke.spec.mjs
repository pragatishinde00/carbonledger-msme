import { test, expect } from '@playwright/test';
import { expected, quickLogin, watchErrors, kpiValue, num } from './helpers.mjs';

test('owner: load samples, dashboard equals hand calculation, all pages render', async ({ page }) => {
  const errs = watchErrors(page);
  await quickLogin(page, 'owner');
  await page.goto('/app/#/upload');
  await page.getByRole('button', { name: /load sample data/i }).click();
  await expect(page.locator('#sprog .alert.ok')).toBeVisible({ timeout: 90000 });
  await page.goto('/app/#/dashboard');
  await expect(page.locator('#c1')).toBeVisible({ timeout: 20000 });
  const x = expected();
  expect(num(await kpiValue(page, /Scope 2/))).toBeCloseTo(x.s2, 1);
  expect(num(await kpiValue(page, /Scope 1/))).toBeCloseTo(x.s1, 1);
  expect(num(await kpiValue(page, /Scope 3/))).toBeCloseTo(x.s3, 1);
  expect(num(await kpiValue(page, /Total emissions/))).toBeCloseTo(x.total, 1);
  for (const p of ['home', 'records', 'simulator', 'upgrades', 'passport', 'team', 'settings', 'help']) {
    await page.goto('/app/#/' + p); await page.waitForTimeout(600);
    await expect(page.locator('#view')).not.toContainText('Something went wrong'); await expect(page.locator('#view .skeleton')).toHaveCount(0, { timeout: 15000 });
    console.log(p, (await page.locator('#view').innerText()).replace(/\s+/g, ' ').slice(0, 90));
  }
  expect(errs).toEqual([]);
});

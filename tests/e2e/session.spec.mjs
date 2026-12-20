import { test, expect } from '@playwright/test';
import { quickLogin } from './helpers.mjs';

const MIN = 60 * 1000;

test('15-min inactivity timeout works across idle, reopen/power-off, activity, cross-tab, and manual sign-out', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  // 1. Login sets cl_last_active
  await quickLogin(page, 'owner');
  const ts1 = Number(await page.evaluate(() => localStorage.getItem('cl_last_active')));
  expect(ts1).toBeGreaterThan(0);

  // 2. Simulate Chrome closed / PC powered off for 10 minutes (< 15 min) -> STAYS signed in, keeps remaining 5 min
  const tenMinAgo = Date.now() - 10 * MIN;
  await page.evaluate((t) => localStorage.setItem('cl_last_active', String(t)), tenMinAgo);
  const page2 = await ctx.newPage();
  await page2.goto('/app/?backend=local#/home');
  await expect(page2.locator('#view')).toBeVisible({ timeout: 15000 });
  const tsAfter10 = Number(await page2.evaluate(() => localStorage.getItem('cl_last_active')));
  expect(tsAfter10).toBe(tenMinAgo); // reopening alone does NOT grant a free extra 15 min
  await page2.close();

  // 3. Simulate Chrome closed / PC powered off for 16 minutes (> 15 min) -> AUTO LOGOUT with notice
  await page.evaluate((t) => localStorage.setItem('cl_last_active', String(t)), Date.now() - 16 * MIN);
  const page3 = await ctx.newPage();
  await page3.goto('/app/?backend=local#/dashboard');
  await expect(page3.locator('#idle-msg')).toBeVisible({ timeout: 15000 });
  await expect(page3.locator('#email')).toBeVisible();
  expect(await page3.evaluate(() => localStorage.getItem('cl_last_active'))).toBeNull();
  expect(await page3.evaluate(() => localStorage.getItem('cl_session'))).toBeNull();
  await page3.close();

  // 4. Open tab wakes up after > 15 min idle -> AUTO LOGOUT on focus
  await quickLogin(page, 'owner');
  await page.evaluate((t) => localStorage.setItem('cl_last_active', String(t)), Date.now() - 16 * MIN);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#idle-msg')).toBeVisible({ timeout: 15000 });

  // 5. Activity refreshes timestamp (after >1s high-freq guard)
  await quickLogin(page, 'owner');
  await page.waitForTimeout(1100);
  const oldTs = Date.now() - 2 * MIN;
  await page.evaluate((t) => localStorage.setItem('cl_last_active', String(t)), oldTs);
  await page.mouse.click(200, 200);
  await page.waitForTimeout(200);
  const refreshed = Number(await page.evaluate(() => localStorage.getItem('cl_last_active')));
  expect(refreshed).toBeGreaterThan(oldTs + MIN);

  // 6. Cross-tab sync: Tab A times out -> Tab B logs out automatically too
  const tabB = await ctx.newPage();
  await tabB.goto('/app/?backend=local#/home');
  await expect(tabB.locator('#view')).toBeVisible({ timeout: 15000 });
  await page.evaluate((t) => localStorage.setItem('cl_last_active', String(t)), Date.now() - 16 * MIN);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#idle-msg')).toBeVisible({ timeout: 15000 });
  await expect(tabB.locator('#idle-msg')).toBeVisible({ timeout: 15000 });
  await tabB.close();

  // 7. Manual sign-out clears cl_last_active and does NOT show timeout notice
  await quickLogin(page, 'owner');
  await page.locator('#signout').click();
  await expect(page.locator('#email')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#idle-msg')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('cl_last_active'))).toBeNull();

  await ctx.close();
});

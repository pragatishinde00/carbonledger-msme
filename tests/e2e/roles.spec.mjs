import { test, expect } from '@playwright/test';
import { quickLogin, watchErrors } from './helpers.mjs';

const signOut = async (page) => { await page.locator('#signout').click(); await page.waitForSelector('#email', { timeout: 20000 }); };

test('A-to-Z roles: Owner invites Accountant, Accountant read-only settings, Buyer settings & unlink, Admin companies', async ({ page }) => {
  const errs = watchErrors(page);

  // 1. OWNER creates Team Invite Code for Accountant + Buyer Invite Code
  await quickLogin(page, 'owner');
  await page.goto('/app/#/team');
  await page.getByRole('button', { name: 'Create team invite' }).click();
  await expect(page.locator('#tinv code').first()).toBeVisible();
  const teamCode = (await page.locator('#tinv code').first().innerText()).trim();
  expect(teamCode).toHaveLength(8);
  await page.getByRole('button', { name: 'Create invite code' }).click();
  await expect(page.locator('#inv code').first()).toBeVisible();
  const buyerCode = (await page.locator('#inv code').first().innerText()).trim();
  await signOut(page);

  // 2. ACCOUNTANT registers -> verifies -> joins Owner company via team invite code
  await page.goto('/app/?backend=local#/register');
  await page.fill('#name', 'Priya Nair');
  await page.fill('#email', 'priya.nair@sahyadriprecision.in');
  await page.fill('#password', 'Priya@Books26');
  await page.selectOption('#role', 'accountant');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('button', { name: /open verification link/i }).click();
  await expect(page.locator('#jcode')).toBeVisible();
  await page.fill('#jcode', teamCode);
  await page.getByRole('button', { name: 'Join company' }).click();
  await expect(page.locator('#view')).toContainText('Upload bills');

  // Accountant sees read-only Company Settings (no Save button!)
  await page.goto('/app/#/settings');
  await expect(page.locator('#view')).toContainText('read-only');
  await expect(page.locator('#name')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);

  // Accountant cannot create Team Invites or remove members
  await page.goto('/app/#/team');
  await expect(page.locator('#view')).toContainText('Priya Nair');
  await expect(page.getByRole('button', { name: 'Create team invite' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
  await signOut(page);

  // 3. BUYER links supplier, edits buyer Company Settings, unlinks supplier
  await quickLogin(page, 'buyer');
  await page.goto('/app/#/buyer');
  await page.fill('#code', buyerCode);
  await page.getByRole('button', { name: 'Link supplier' }).click();
  await expect(page.locator('#view tbody')).toContainText('Sahyadri Precision');
  await page.getByRole('button', { name: 'Unlink' }).click();
  await page.locator('dialog button[value="ok"]').click();
  await expect(page.locator('#view')).toContainText('No suppliers linked yet');

  await page.goto('/app/#/settings');
  await expect(page.locator('#gstin')).toHaveCount(0); // Buyer has simplified settings
  await expect(page.locator('#name')).toBeVisible();
  await signOut(page);

  // 4. ADMIN sees Companies tab + Users tab
  await quickLogin(page, 'admin');
  await page.goto('/app/#/admin');
  await page.getByRole('tab', { name: 'Companies' }).click();
  await expect(page.locator('#pane')).toContainText('Sahyadri Precision Components Pvt Ltd');
  await expect(page.locator('#pane')).toContainText('Vistara Automotive Systems Ltd');
  await page.getByRole('tab', { name: 'Users' }).click();
  await expect(page.locator('#pane')).toContainText('Priya Nair');

  expect(errs).toEqual([]);
});

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { quickLogin, watchErrors, kpiValue, num, expected } from './helpers.mjs';

const BILL = new URL('../../samples/electricity/bill_2025-04.pdf', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const signOut = async (page) => { await page.locator('#signout').click(); await page.waitForSelector('#f'); };
const dl = async (page, action) => { const [d] = await Promise.all([page.waitForEvent('download'), action()]); return d; };

test('full journey: register -> upload -> review -> passport -> verify -> buyer -> admin', async ({ page, browserName }) => {
  const errs = watchErrors(page);
  // ---- register new owner, verify, onboard ----
  await page.goto('/app/?backend=local#/register');
  await page.fill('#name', 'Kavita Joshi'); await page.fill('#email', 'kavita.joshi@joshiplastics.in'); await page.fill('#password', 'Joshi@Plast2026');
  await page.selectOption('#role', 'owner'); await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('button', { name: /open verification link/i }).click();
  await page.fill('#name', 'Joshi Plastic Moulders LLP'); await page.fill('#gstin', '27AABFJ1234C1Z5'); await page.selectOption('#sector', 'plastics');
  await page.getByRole('button', { name: 'Next' }).click(); await page.fill('#revenue', '45000000'); await page.fill('#output', '800');
  await page.getByRole('button', { name: 'Next' }).click(); await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.locator('#view')).toContainText('Upload bills');
  // bad GSTIN is rejected in settings
  await page.goto('/app/#/settings'); await page.fill('#gstin', 'BAD123'); await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.locator('#gerr')).not.toBeEmpty();
  // ---- upload a real PDF, review, correct a value, confirm ----
  await page.goto('/app/#/upload');
  await page.setInputFiles('#pick', BILL);
  await expect(page.locator('[data-ok]')).toBeVisible({ timeout: 30000 });
  const kwh = await page.locator('[id$="-kwh"]').inputValue(); expect(Number(kwh)).toBeGreaterThan(1000);
  await page.fill('[id$="-kwh"]', String(Number(kwh) + 1));   // user correction -> edit log
  await page.locator('[data-ok]').click(); await expect(page.locator('#queue')).toContainText('Saved');
  await page.goto('/app/#/records'); await page.getByRole('tab', { name: 'Edit log' }).click();
  await expect(page.locator('#view')).toContainText('electricity.kwh');
  // duplicate hash detection
  await page.goto('/app/#/upload'); await page.setInputFiles('#pick', BILL);
  await expect(page.locator('.alert.warn').filter({ hasText: 'already uploaded' })).toBeVisible({ timeout: 30000 });
  // kVAh-only bill is flagged, not used
  await page.setInputFiles('#pick', { name: 'kvah_only.txt', mimeType: 'text/plain', buffer: Buffer.from('Consumer No 123456789\nBilling Period 01-05-2025 to 31-05-2025\nBilled Units (kVAh): 9,000\nTotal Amount Payable 80000') });
  await expect(page.locator('.alert.bad').filter({ hasText: 'only kVAh' })).toBeVisible({ timeout: 30000 });
  // ---- owner loads samples for the seeded company instead (passport needs full data) ----
  await signOut(page); await quickLogin(page, 'owner');
  await page.goto('/app/#/upload'); await page.getByRole('button', { name: /load sample data/i }).click();
  await expect(page.locator('#sprog .alert.ok')).toBeVisible({ timeout: 90000 });
  // simulator toggles change the combined numbers
  await page.goto('/app/#/simulator'); await expect(page.locator('#sum .kpi').first()).toBeVisible();
  const before = await kpiValue(page, /Saved per year/);
  await page.locator('[data-u]').first().uncheck();
  await expect.poll(async () => kpiValue(page, /Saved per year/)).not.toBe(before);
  await page.getByRole('button', { name: /add ticked upgrades/i }).click();
  await page.goto('/app/#/upgrades'); await expect(page.locator('#view tbody tr').first()).toBeVisible();
  // ---- passport ----
  await page.goto('/app/#/passport');
  const got = []; page.on('download', (d) => got.push(d));
  await page.getByRole('button', { name: /generate passport/i }).click();
  await expect.poll(() => got.length, { timeout: 30000 }).toBe(2);
  const pdfD = got.find((d) => d.suggestedFilename().endsWith('.pdf')), jsonD = got.find((d) => d.suggestedFilename().endsWith('.json'));
  const payload = JSON.parse(readFileSync(await jsonD.path(), 'utf8')); const exp = expected();
  expect(payload.emissions.total_tCO2e).toBeCloseTo(exp.total, 1); expect(payload.documents.length).toBe(25); expect(payload.factorVersion).toBe('2026.1');
  const pdfBytes = readFileSync(await pdfD.path()); expect(pdfBytes.slice(0, 4).toString()).toBe('%PDF'); expect(pdfBytes.length).toBeGreaterThan(8000);
  // ---- public verify page: MATCH and NO MATCH ----
  await page.goto('/verify.html?backend=local&id=' + payload.id);
  await expect(page.locator('#info')).toContainText('Passport data intact');
  await page.setInputFiles('#files', new URL('../../samples/electricity/bill_2025-04.pdf', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
  await expect(page.locator('[data-result="MATCH"]')).toHaveCount(1);
  const orig = readFileSync(new URL('../../samples/electricity/bill_2025-05.pdf', import.meta.url));
  await page.setInputFiles('#files', { name: 'bill_2025-05.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([orig, Buffer.from(' ')]) });
  await expect(page.locator('[data-result="NO MATCH"]')).toHaveCount(1); await expect(page.locator('[data-result="MATCH"]')).toHaveCount(0);
  // unknown id
  await page.goto('/verify.html?backend=local&id=CL-NOPE'); await expect(page.locator('#manual')).toBeVisible();
  // ---- buyer links supplier ----
  await page.goto('/app/#/team'); await page.getByRole('button', { name: /create invite code/i }).click();
  const code = (await page.locator('#inv code').first().innerText()).trim(); expect(code).toHaveLength(8);
  await signOut(page); await quickLogin(page, 'buyer');
  await page.goto('/app/#/buyer'); await page.fill('#code', 'BADCODE1'); await page.getByRole('button', { name: 'Link supplier' }).click(); await expect(page.locator('#msg')).toContainText('not found');
  await page.fill('#code', code); await page.getByRole('button', { name: 'Link supplier' }).click();
  await expect(page.locator('#view tbody')).toContainText('Waiting for passport');
  await signOut(page); await quickLogin(page, 'owner'); await page.goto('/app/#/passport');
  await page.locator('[data-share]').first().check(); await page.waitForTimeout(400);
  await signOut(page); await quickLogin(page, 'buyer'); await page.goto('/app/#/buyer');
  await expect(page.locator('#view tbody')).toContainText('Passport shared');
  const vhref = await page.locator('#view tbody a', { hasText: 'Verify page' }).getAttribute('href');
  expect(vhref).toContain('/verify.html?id=');
  expect(vhref).not.toContain('/js/verify.html');
  const csv = await dl(page, () => page.getByRole('button', { name: 'Download CSV' }).click()); expect(readFileSync(await csv.path(), 'utf8')).toContain('Sahyadri Precision');
  // buyer cannot reach supplier pages
  await page.goto('/app/#/upload'); await expect(page.locator('#view')).toContainText('Link a supplier');
  // ---- admin edits factors -> dashboard recomputes ----
  await signOut(page); await quickLogin(page, 'admin'); await page.goto('/app/#/admin');
  await page.getByRole('button', { name: 'Add new version' }).click(); await page.fill('#vid', '2027.1'); await page.fill('#vl', 'Test grid 0.8'); await page.fill('#gv', '0.8'); await page.fill('#gs', 'Admin override for e2e');
  await page.locator('dialog button[value="ok"]').click(); await page.locator('[data-def="2027.1"]').click();
  await signOut(page); await quickLogin(page, 'owner'); await page.goto('/app/#/dashboard'); await expect(page.locator('#c1')).toBeVisible({ timeout: 20000 });
  expect(num(await kpiValue(page, /Scope 2/))).toBeCloseTo((expected().kwh * 0.8) / 1000, 1);
  expect(errs.filter((e) => !/Failed to load resource.*404/.test(e))).toEqual([]);
});

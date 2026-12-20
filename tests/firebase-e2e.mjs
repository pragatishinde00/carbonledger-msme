// End-to-end test against the REAL FirebaseAdapter + Auth & Firestore Local Emulators.
// Run via: firebase emulators:exec --project carbonledger-msme --only auth,firestore "node tests/firebase-e2e.mjs"
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { start } from '../tools/server.mjs';
import { expected } from './e2e/helpers.mjs';

const PROJECT = 'carbonledger-msme';
const AUTH_EMU = 'http://127.0.0.1:9099';
const FS_EMU = 'http://127.0.0.1:8080';

async function verifyEmailInEmulator(email) {
  const r = await fetch(`${AUTH_EMU}/emulator/v1/projects/${PROJECT}/oobCodes`);
  const j = await r.json();
  const code = [...(j.oobCodes || [])].reverse().find((c) => c.email === email && c.requestType === 'VERIFY_EMAIL');
  assert.ok(code && code.oobLink, `Verification link not found in emulator for: ${email}`);
  const rv = await fetch(code.oobLink);
  assert.ok(rv.ok, 'Failed to open emulator verify link: ' + (await rv.text()));
  const rl = await fetch(`${AUTH_EMU}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({}),
  });
  const jl = await rl.json();
  const u = (jl.userInfo || []).find((x) => x.email === email);
  assert.ok(u, `Emulator user not found after verify: ${email}`);
  return u.localId;
}

async function setAdminRoleInEmulator(uid) {
  const url = `${FS_EMU}/v1/projects/${PROJECT}/databases/(default)/documents/users/${uid}?updateMask.fieldPaths=role`;
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { role: { stringValue: 'admin' } } }),
  });
  assert.ok(r.ok, 'Failed to set admin role: ' + (await r.text()));
}

const kpiValue = async (page, re) => (await page.locator('.kpi', { has: page.locator('.label', { hasText: re }) }).first().locator('.value').innerText()).trim();
const num = (s) => parseFloat(String(s).replace(/[^0-9.\-]/g, ''));
const signOut = async (page) => { await page.locator('#signout').click(); await page.waitForSelector('#email', { timeout: 20000 }); };

const srv = await start(5185);
const browser = await chromium.launch();
const errs = [];
try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));

  // 1. Register Owner + verify email via emulator + onboard
  console.log('1) Register owner...');
  await page.goto('http://localhost:5185/app/?backend=firebase&emulator=1#/register');
  await page.waitForSelector('#f', { timeout: 25000 });
  await page.fill('#name', 'Rajesh Kulkarni');
  await page.fill('#email', 'rajesh@sahyadri.in');
  await page.fill('#password', 'Sahyadri@2026');
  await page.selectOption('#role', 'owner');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.waitForSelector('#v', { timeout: 20000 });
  await verifyEmailInEmulator('rajesh@sahyadri.in');
  await page.click('#v');
  await page.waitForSelector('#name', { timeout: 20000 });
  await page.fill('#name', 'Sahyadri Precision Pvt Ltd');
  await page.fill('#gstin', '27AAKCS4821M1ZQ');
  await page.selectOption('#sector', 'auto_parts');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.fill('#revenue', '184000000');
  await page.fill('#output', '1250000');
  await page.fill('#outputUnit', 'components');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForSelector('#view', { timeout: 20000 });

  // 2. Upload single real bill + edit kWh -> editLog
  console.log('2) Upload & edit bill...');
  await page.goto('http://localhost:5185/app/#/upload');
  await page.setInputFiles('#pick', 'samples/electricity/bill_2025-04.pdf');
  await page.waitForSelector('[data-ok]', { timeout: 30000 });
  const kwh = await page.locator('[id$="-kwh"]').inputValue();
  await page.fill('[id$="-kwh"]', String(Number(kwh) + 1));
  await page.click('[data-ok]');
  await page.waitForSelector('#queue .badge.ok', { timeout: 20000 });
  await page.goto('http://localhost:5185/app/#/records');
  await page.getByRole('tab', { name: 'Edit log' }).click();
  assert.ok((await page.locator('#view').innerText()).includes('electricity.kwh'), 'Edit log missing electricity.kwh');

  // 3. Remove manual bill, load 25 sample files -> dashboard matches hand calculation
  console.log('3) Load 25 sample files & check dashboard...');
  await page.getByRole('tab', { name: 'Electricity' }).click();
  await page.locator('[data-del]').first().click();
  await page.locator('dialog button[value="ok"]').click();
  await page.waitForTimeout(400);
  await page.goto('http://localhost:5185/app/#/upload');
  await page.getByRole('button', { name: /load sample data/i }).click();
  await page.waitForSelector('#sprog .alert.ok', { timeout: 90000 });
  await page.goto('http://localhost:5185/app/#/dashboard');
  await page.waitForSelector('#c1', { timeout: 20000 });
  const exp = expected();
  const s1 = num(await kpiValue(page, /Scope 1/));
  const s2 = num(await kpiValue(page, /Scope 2/));
  const s3 = num(await kpiValue(page, /Scope 3/));
  const tot = num(await kpiValue(page, /Total emissions/));
  assert.ok(Math.abs(s1 - exp.s1) < 0.2, `s1 ${s1} != ${exp.s1}`);
  assert.ok(Math.abs(s2 - exp.s2) < 0.2, `s2 ${s2} != ${exp.s2}`);
  assert.ok(Math.abs(s3 - exp.s3) < 0.2, `s3 ${s3} != ${exp.s3}`);
  assert.ok(Math.abs(tot - exp.total) < 0.3, `tot ${tot} != ${exp.total}`);
  console.log('   Dashboard OK:', { s1, s2, s3, tot });

  // 4. Simulator toggle + checklist
  console.log('4) Simulator & checklist...');
  await page.goto('http://localhost:5185/app/#/simulator');
  await page.waitForSelector('#sum .kpi', { timeout: 20000 });
  const before = await kpiValue(page, /Saved per year/);
  await page.locator('[data-u]').first().uncheck();
  await page.waitForTimeout(300);
  assert.notEqual(await kpiValue(page, /Saved per year/), before, 'Simulator toggle did not update');
  await page.getByRole('button', { name: /add ticked upgrades/i }).click();
  await page.waitForTimeout(600);
  await page.goto('http://localhost:5185/app/#/upgrades');
  await page.waitForSelector('#view tbody tr', { timeout: 15000 });

  // 5. Generate passport PDF + JSON & verify public page MATCH / NO MATCH
  console.log('5) Passport + public verify...');
  await page.goto('http://localhost:5185/app/#/passport');
  const got = [];
  page.on('download', (d) => got.push(d));
  await page.getByRole('button', { name: /generate passport/i }).click();
  const t0 = Date.now();
  while (got.length < 2 && Date.now() - t0 < 30000) await page.waitForTimeout(200);
  assert.equal(got.length, 2, 'Expected PDF + JSON downloads');
  const jsonD = got.find((d) => d.suggestedFilename().endsWith('.json'));
  const payload = JSON.parse(readFileSync(await jsonD.path(), 'utf8'));
  assert.equal(payload.documents.length, 25);
  assert.ok(Math.abs(payload.emissions.total_tCO2e - exp.total) < 0.3);

  await page.goto(`http://localhost:5185/verify.html?backend=firebase&emulator=1&id=${payload.id}`);
  await page.waitForSelector('#info .badge.ok', { timeout: 15000 });
  assert.ok((await page.locator('#info').innerText()).includes('Passport data intact'));
  await page.setInputFiles('#files', 'samples/electricity/bill_2025-04.pdf');
  await page.waitForSelector('[data-result="MATCH"]', { timeout: 10000 });
  const orig = readFileSync('samples/electricity/bill_2025-05.pdf');
  await page.setInputFiles('#files', { name: 'bill_2025-05.pdf', mimeType: 'application/pdf', buffer: Buffer.concat([orig, Buffer.from(' ')]) });
  await page.waitForSelector('[data-result="NO MATCH"]', { timeout: 10000 });

  // 6. Invite code -> Buyer registers -> links -> Owner shares -> Buyer sees & downloads CSV
  console.log('6) Two-user Buyer <-> Supplier flow...');
  await page.goto('http://localhost:5185/app/#/team');
  await page.getByRole('button', { name: /create invite code/i }).click();
  await page.waitForSelector('#inv code', { timeout: 15000 });
  const code = (await page.locator('#inv code').first().innerText()).trim();
  assert.equal(code.length, 8);
  await signOut(page);

  await page.goto('http://localhost:5185/app/#/register');
  await page.fill('#name', 'Arvind Menon');
  await page.fill('#email', 'arvind@vistara.in');
  await page.fill('#password', 'Vistara@Buyer26');
  await page.selectOption('#role', 'buyer');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.waitForSelector('#v', { timeout: 20000 });
  await verifyEmailInEmulator('arvind@vistara.in');
  await page.click('#v');
  await page.fill('#name', 'Vistara Automotive Ltd');
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForSelector('#code', { timeout: 20000 });
  await page.fill('#code', code);
  await page.getByRole('button', { name: 'Link supplier' }).click();
  await page.waitForTimeout(800);
  assert.ok((await page.locator('#view tbody').innerText()).includes('Waiting for passport'));
  await signOut(page);

  await page.fill('#email', 'rajesh@sahyadri.in');
  await page.fill('#password', 'Sahyadri@2026');
  await page.click('button[type="submit"]');
  await page.waitForSelector('#view', { timeout: 20000 });
  await page.goto('http://localhost:5185/app/#/passport');
  await page.waitForSelector('[data-share]', { timeout: 15000 });
  await page.locator('[data-share]').first().check();
  await page.waitForTimeout(600);
  await signOut(page);

  await page.fill('#email', 'arvind@vistara.in');
  await page.fill('#password', 'Vistara@Buyer26');
  await page.click('button[type="submit"]');
  await page.waitForSelector('#view tbody', { timeout: 20000 });
  assert.ok((await page.locator('#view tbody').innerText()).includes('Passport shared'), 'Buyer did not see shared passport');
  const [csvD] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  assert.ok(readFileSync(await csvD.path(), 'utf8').includes('Sahyadri Precision'));
  await signOut(page);

  // 7. Admin registers -> role escalated via console/admin REST -> adds factor 2027.1 -> owner recomputes
  console.log('7) Admin factor update...');
  await page.goto('http://localhost:5185/app/#/register');
  await page.fill('#name', 'Sanjay Iyer');
  await page.fill('#email', 'sanjay@carbonledger.app');
  await page.fill('#password', 'Ledger@Admin26');
  await page.selectOption('#role', 'owner');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.waitForSelector('#v', { timeout: 20000 });
  const adminUid = await verifyEmailInEmulator('sanjay@carbonledger.app');
  await setAdminRoleInEmulator(adminUid);
  await page.click('#v');
  await page.fill('#name', 'CarbonLedger Admin');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.waitForSelector('#view', { timeout: 20000 });
  await page.goto('http://localhost:5185/app/#/admin');
  await page.waitForSelector('#newv', { timeout: 15000 });
  await page.click('#newv');
  await page.fill('#vid', '2027.1');
  await page.fill('#vl', 'Test grid 0.8');
  await page.fill('#gv', '0.8');
  await page.fill('#gs', 'Emulator E2E');
  await page.locator('dialog button[value="ok"]').click();
  await page.waitForSelector('[data-def="2027.1"]', { timeout: 15000 });
  await page.click('[data-def="2027.1"]');
  await page.waitForTimeout(500);
  await signOut(page);

  await page.fill('#email', 'rajesh@sahyadri.in');
  await page.fill('#password', 'Sahyadri@2026');
  await page.click('button[type="submit"]');
  await page.waitForSelector('#view', { timeout: 20000 });
  await page.goto('http://localhost:5185/app/#/dashboard');
  await page.waitForSelector('#c1', { timeout: 20000 });
  const s2New = num(await kpiValue(page, /Scope 2/));
  assert.ok(Math.abs(s2New - (exp.kwh * 0.8) / 1000) < 0.3, `Expected recomputed Scope 2 ${(exp.kwh * 0.8) / 1000}, got ${s2New}`);
  console.log('   Recomputed Scope 2 OK:', s2New);

  // Allow expected console messages only (none expected!)
  const realErrs = errs.filter((e) => !/favicon/i.test(e));
  assert.deepEqual(realErrs, [], 'Console/page errors: ' + realErrs.join(' | '));
  console.log('ALL FIREBASE EMULATOR E2E FLOWS PASSED!');
} finally {
  if (errs.length) console.log('CAPTURED ERRORS:', errs);
  await browser.close();
  srv.close();
}

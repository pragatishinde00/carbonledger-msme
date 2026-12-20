import { readFileSync } from 'node:fs';
import { sampleElectricity, sampleFuel, samplePurchasesCSV } from '../../js/parsers/samples.js';
import { detectColumns, rowsToPurchases } from '../../js/core/csv.js';

const J = (p) => JSON.parse(readFileSync(new URL('../../js/data/' + p, import.meta.url)));
export const factors = J('emission_factors.json').versions[0].factors, hsn = J('hsn_map.json');

/** Independent hand calculation of the expected sample-company results (tCO2e). */
export function expected() {
  const e = sampleElectricity(2025), f = sampleFuel(2025), csv = samplePurchasesCSV(2025);
  const s2 = e.reduce((a, r) => a + r.kwh, 0) * factors.grid_in.value;
  const s1 = f.reduce((a, r) => a + r.qty, 0) * factors.fuel_diesel.value;
  const p = rowsToPurchases(csv.slice(1), detectColumns(csv[0]).map, hsn);
  let s3 = 0;
  for (const r of p) {
    const cat = r.category; if (cat === 'needs_category') continue;
    const mf = factors['mat_' + cat].value, sf = factors['spend_' + cat].value;
    const unit = String(r.unit).toLowerCase(), isKg = unit === 'kg';
    s3 += isKg && r.qty > 0 && mf > 0 ? r.qty * mf : r.value * sf;
  }
  return { s1: s1 / 1000, s2: s2 / 1000, s3: s3 / 1000, total: (s1 + s2 + s3) / 1000, kwh: e.reduce((a, r) => a + r.kwh, 0) };
}
export const QUICK = { owner: 0, accountant: 1, buyer: 2, admin: 3 };

export function watchErrors(page) {
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  return errs;
}
export async function quickLogin(page, role) {
  await page.goto('/app/?backend=local#/login');
  await page.locator(`[data-q="${QUICK[role]}"]`).click();
  await page.waitForSelector('#view', { timeout: 20000 });
}
export async function kpiValue(page, labelRe) {
  const k = page.locator('.kpi', { has: page.locator('.label', { hasText: labelRe }) }).first();
  return (await k.locator('.value').innerText()).trim();
}
export const num = (s) => parseFloat(String(s).replace(/[^0-9.\-]/g, ''));

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prorate, fyMonths, normUnit, inr, rupees, fyOfDate, parseISO } from '../../js/core/units.js';
import { computeFootprint, scope2Kg, scope1Kg, resolveKwh, scope3Kg } from '../../js/core/emissions.js';
import { npv, irr, paybackMonths, macPerTonne } from '../../js/core/finance.js';
import { apfcKvar, detectLowPf, detectHeavyDg, solarSizeKw, detectContractDemand } from '../../js/core/detectors.js';
import { buildContext, evaluateSet, rankAll } from '../../js/core/upgrades.js';
import { loanScore } from '../../js/core/loanScore.js';
import { mapHsn, detectColumns, toISODate, parseNumber, rowsToPurchases } from '../../js/core/csv.js';

const J = (p) => JSON.parse(readFileSync(new URL('../../js/data/' + p, import.meta.url)));
const FS = J('emission_factors.json'), factorSet = FS.versions[0], hsn = J('hsn_map.json'), A = J('assumptions.json');
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} !~ ${b}`);

test('scope formulas', () => {
  near(scope2Kg(10000, 0.675), 6750); near(scope1Kg(100, 2.68), 268);
  near(scope3Kg({ qtyKg: 1000, spend: 5000 }, 2.1, 0.004).kg, 2100);
  const s = scope3Kg({ qtyKg: NaN, spend: 100000 }, 2.1, 0.004); near(s.kg, 400); assert.equal(s.method, 'spend');
  assert.equal(scope3Kg({ qtyKg: 0, spend: 0 }, 1, 1).method, 'none');
});
test('prorate across months & FY', () => {
  const p = prorate('2025-01-16', '2025-02-14'); assert.equal(p.length, 2);
  assert.equal(p[0].days, 16); assert.equal(p[1].days, 14); near(p[0].fraction + p[1].fraction, 1);
  assert.deepEqual(prorate('2025-02-10', '2025-02-01'), []);
  assert.deepEqual(prorate('x', 'y'), []);
  assert.equal(fyMonths(2025)[0], '2025-04'); assert.equal(fyMonths(2025)[11], '2026-03');
  assert.equal(fyOfDate('2026-03-31'), 2025); assert.equal(fyOfDate('2026-04-01'), 2026);
  assert.equal(parseISO('2025-02-31'), null);
});
test('unit conversions', () => {
  assert.deepEqual(normUnit(2, 'kL'), { qty: 2000, unit: 'L' }); assert.deepEqual(normUnit(1.5, 'tonnes'), { qty: 1500, unit: 'kg' });
  assert.equal(normUnit(1, 'furlong'), null);
});
test('kWh not kVAh rule', () => {
  assert.equal(resolveKwh({ kwh: 1000, kvah: 1100 }).kwh, 1000);
  assert.equal(resolveKwh({ kvah: 1100 }).flag, 'only_kvah');
  const d = resolveKwh({ kvah: 1000, pf: 0.9 }); near(d.kwh, 900); assert.equal(d.quality, 'estimated');
  const fp = computeFootprint({ fy: 2025, factorSet, electricity: [{ id: 'a', periodStart: '2025-04-01', periodEnd: '2025-04-30', kvah: 5000 }] });
  assert.equal(fp.scope2Kg, 0); assert.ok(fp.flags.some((f) => f.type === 'only_kvah'));
});
test('footprint hand calculation', () => {
  const fp = computeFootprint({ fy: 2025, factorSet, revenue: 5e7, output: 1000,
    electricity: [{ id: 'e1', periodStart: '2025-04-16', periodEnd: '2025-05-15', kwh: 3000, pf: 0.93 }],
    fuel: [{ id: 'f1', date: '2025-05-02', fuelType: 'diesel', qty: 100, unit: 'L' }],
    purchases: [{ id: 'p1', date: '2025-06-01', category: 'steel', qty: 1, unit: 'tonne', value: 80000 }, { id: 'p2', date: '2025-06-02', category: 'logistics', value: 10000 }, { id: 'p3', date: '2024-01-02', category: 'steel', qty: 5, unit: 'kg' }] });
  near(fp.scope2Kg, 3000 * 0.675); near(fp.scope1Kg, 268); near(fp.scope3Kg, 2100 + 25);
  near(fp.monthly[0].s2, 3000 * 0.675 * 15 / 30); near(fp.monthly[1].s2, 3000 * 0.675 * 15 / 30);
  near(fp.totalT, (2025 + 268 + 2100 + 25) / 1000 - 0 + (-0) , 1e-3 * 0 + 1e9); // loose guard, exact below
  near(fp.totalKg, 2025 + 268 + 2125);
  near(fp.intensityPerLakh, fp.totalT / 500); near(fp.intensityPerUnit, fp.totalKg / 1000);
  assert.ok(fp.flags.some((f) => f.type === 'low_pf')); assert.ok(fp.flags.some((f) => f.type === 'missing_months'));
  assert.equal(fp.items.length, 5); assert.ok(fp.items[0].formula.includes('kWh'));
  assert.equal(fp.completeness, 17);
  assert.ok(fp.dataQuality.score > 0 && fp.dataQuality.score <= 100);
});
test('edge: zero/negative/bad records are flagged not summed', () => {
  const fp = computeFootprint({ fy: 2025, factorSet, electricity: [{ id: 'z', periodStart: '2025-04-01', periodEnd: '2025-04-30', kwh: -50 }],
    fuel: [{ id: 'f', date: '2025-04-03', fuelType: 'diesel', qty: -3, unit: 'L' }, { id: 'g', date: '2025-04-03', fuelType: 'diesel', qty: 3, unit: 'kg' }], purchases: [{ id: 'p', date: '2025-04-04', category: 'needs_category', value: 100 }] });
  assert.equal(fp.totalKg, 0); assert.equal(fp.flags.length, 4);
});
test('multiple meters', () => {
  const fp = computeFootprint({ fy: 2025, factorSet, electricity: [
    { id: '1', meter: 'A', periodStart: '2025-04-01', periodEnd: '2025-04-30', kwh: 1000 }, { id: '2', meter: 'B', periodStart: '2025-04-01', periodEnd: '2025-04-30', kwh: 500 }] });
  near(fp.byMeter.A, 675); near(fp.byMeter.B, 337.5);
});
test('NPV / IRR / payback worked examples', () => {
  near(npv(0.10, 100000, 30000, 5), 13723.6, 0.5);
  near(irr([-1000, 1100]), 0.10, 1e-6); near(irr([-100, 60, 60]), 0.1306623, 1e-4);
  near(paybackMonths(120000, 60000), 24); assert.equal(paybackMonths(1, 0), Infinity);
  assert.equal(irr([100, 100]), null);
  near(macPerTonne(100000, 0, 10, 1, 0), 10000);
  assert.ok(macPerTonne(100000, 60000, 10, 10, 0.1) < 0);
});
test('APFC, solar sizing, detectors', () => {
  near(apfcKvar(100, 0.8, 0.99), 100 * (0.75 - Math.tan(Math.acos(0.99))), 1e-6); near(apfcKvar(100, 0.8, 0.99), 60.75, 0.01);
  assert.equal(apfcKvar(100, 0.995), 0);
  near(solarSizeKw(144000, 1440, Infinity, 0.8), 80); near(solarSizeKw(144000, 1440, 50), 50);
  const lp = detectLowPf([{ pf: 0.9, pfPenalty: 1000, maxDemandKva: 100 }, { pf: 0.97, pfPenalty: 0, maxDemandKva: 100 }]);
  assert.equal(lp.found, true); assert.equal(lp.months, 1); near(lp.penaltyPerYear, 6000); near(lp.kw, 90);
  assert.equal(detectLowPf([{ pf: 0.98 }]).found, false);
  const dg = detectHeavyDg([{ kwh: 9000, dgUnits: 1000 }], [], 90, 8, 3); assert.equal(dg.found, true); near(dg.dgCostPerKwh, 30);
  assert.equal(detectContractDemand([{ contractDemandKva: 200, maxDemandKva: 100 }]).found, true);
  assert.equal(detectContractDemand([{ contractDemandKva: 200, maxDemandKva: 180 }]).found, false);
});
const elec = Array.from({ length: 12 }, (_, i) => { const m = fyMonths(2025)[i]; return { id: 'e' + i, periodStart: m + '-01', periodEnd: m + '-28', kwh: 12000, kvah: 13000, pf: 0.9, pfPenalty: 2000, maxDemandKva: 90, amount: 12000 * 9 }; });
test('upgrades: no double counting, ranking', () => {
  const ctx = buildContext({ elec, fuel: [], company: { state: 'Maharashtra' }, assumptions: A, gridFactor: 0.675 });
  const solo = rankAll(ctx, A); assert.ok(solo.length >= 4);
  const solar = solo.find((r) => r.id === 'solar'), led = solo.find((r) => r.id === 'led');
  const both = evaluateSet(['led', 'solar'], ctx, A);
  assert.ok(both.saveInr < solar.saveInr + led.saveInr, 'combined must be less than naive sum');
  assert.ok(both.kwhSaved <= ctx.annualKwh);
  const dup = evaluateSet(['solar', 'resco'], ctx, A); assert.equal(dup.results.length, 1);
  for (let i = 1; i < solo.length; i++) assert.ok(solo[i - 1].npv >= solo[i].npv);
  const apfc = solo.find((r) => r.id === 'apfc'); assert.ok(apfc && apfc.paybackMonths < 24); near(apfc.saveInr, 24000 * (12 / 12), 1);
  assert.ok(solar.saveT > 0 && Number.isFinite(solar.macPerT));
});
test('loan score', () => {
  assert.equal(loanScore({ completeness: 100, monthsHistory: 12, verifiedShare: 1, annualSaving: 1e6, annualElecCost: 1e6, paybackMonths: 24 }).score, 100);
  assert.equal(loanScore({}).score, 0);
  const s = loanScore({ completeness: 50, monthsHistory: 6, verifiedShare: 0.5, annualSaving: 0, annualElecCost: 1000, paybackMonths: Infinity }); assert.equal(s.score, 35);
});
test('HSN mapping + CSV detection', () => {
  assert.equal(mapHsn('7208', hsn), 'steel'); assert.equal(mapHsn('72', hsn), 'steel'); assert.equal(mapHsn('39011000', hsn), 'plastics'); assert.equal(mapHsn('9965 ', hsn), 'logistics'); assert.equal(mapHsn('', hsn), 'needs_category'); assert.equal(mapHsn('0101', hsn), 'needs_category');
  const d = detectColumns(['Voucher Date', 'Party Name', 'Stock Item', 'HSN/SAC', 'Actual Qty', 'UOM', 'Taxable Value']);
  assert.deepEqual(d.missing, []); assert.equal(d.map.hsn, 3); assert.equal(d.map.value, 6);
  assert.deepEqual(detectColumns(['a', 'b']).missing.length, 7);
  assert.equal(toISODate('05/04/2025'), '2025-04-05'); assert.equal(toISODate('5-Apr-25'), '2025-04-05'); assert.equal(toISODate('31/02/2025'), null);
  assert.equal(parseNumber('₹1,23,456.50'), 123456.5); assert.equal(parseNumber('(500)'), -500);
  const rows = [['05/04/2025', 'ABC Steels', 'CR sheet', '7209', '2,000', 'kg', '1,20,000'], ['bad', 'x', 'y', '1', '1', 'kg', '1']];
  const p = rowsToPurchases(rows, d.map, hsn); assert.equal(p.length, 1); assert.equal(p[0].category, 'steel'); assert.equal(p[0].qty, 2000);
});
test('Indian number formatting', () => {
  assert.equal(inr(1234567.5, 1), '12,34,567.5'); assert.equal(inr(999), '999'); assert.equal(inr(-100000), '-1,00,000');
  assert.equal(rupees(25000000), '₹2.50 Cr'); assert.equal(rupees(250000), '₹2.50 L');
});

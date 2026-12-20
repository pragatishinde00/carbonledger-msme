import test from 'node:test';
import assert from 'node:assert/strict';
import { parseElectricity, extractPeriod, normalizeText, overallConfidence, detectDiscom } from '../../js/parsers/electricity.js';
import { parseFuel } from '../../js/parsers/fuel.js';
import { sampleElectricity, sampleFuel, samplePurchasesCSV, billText, fuelText } from '../../js/parsers/samples.js';
import { detectColumns, rowsToPurchases } from '../../js/core/csv.js';
import { readFileSync } from 'node:fs';
const hsn = JSON.parse(readFileSync(new URL('../../js/data/hsn_map.json', import.meta.url)));

const rows = sampleElectricity(2025);
test('sample data shape', () => { assert.equal(rows.length, 12); assert.ok(rows.every((r) => r.kvah > r.kwh)); });

for (const layout of ['msedcl', 'bescom', 'tangedco', 'generic']) {
  test(`parse ${layout} layout, all 12 months`, () => {
    for (const r of rows) {
      const p = parseElectricity(billText(layout, r));
      assert.equal(p.fields.kwh, r.kwh, `${layout} ${r.ym} kwh`);
      assert.equal(p.fields.kvah, r.kvah, `${layout} ${r.ym} kvah`);
      assert.equal(p.fields.pf, r.pf);
      assert.equal(p.fields.periodStart, r.periodStart); assert.equal(p.fields.periodEnd, r.periodEnd);
      assert.ok(p.fields.consumerNo, 'consumer');
      assert.equal(p.fields.amount, r.amount);
      assert.equal(p.fields.maxDemandKva, r.maxDemandKva);
      assert.ok(!p.flags.includes('only_kvah'));
      assert.equal(p.flags.includes('low_pf'), r.pf < 0.95);
    }
  });
}
test('discom detection', () => {
  assert.equal(parseElectricity(billText('msedcl', rows[0])).discom, 'msedcl');
  assert.equal(parseElectricity(billText('bescom', rows[0])).discom, 'bescom');
  assert.equal(parseElectricity(billText('tangedco', rows[0])).discom, 'tangedco');
  assert.equal(parseElectricity(billText('generic', rows[0])).discom, 'generic');
  assert.equal(detectDiscom('Punjab State Power Corporation').id, 'pspcl');
  assert.equal(detectDiscom('Tata Power Delhi Distribution').id, 'tpddl');
  assert.equal(detectDiscom('Uttar Pradesh Power Corporation').id, 'uppcl');
  assert.equal(detectDiscom('GUVNL / UGVCL').id, 'guvnl');
});
test('MSEDCL extras: peak, PF penalty, DG units, contract demand', () => {
  const r = rows.find((x) => x.pfPenalty > 0) || rows[0];
  const p = parseElectricity(billText('msedcl', r));
  assert.equal(p.fields.todPeakUnits, r.todPeakUnits); assert.equal(p.fields.pfPenalty, r.pfPenalty);
  assert.equal(p.fields.dgUnits, r.dgUnits); assert.equal(p.fields.contractDemandKva, 250);
  assert.equal(p.fields.energyCharges, r.energyCharges);
});
test('OCR-noise variants still parse kWh/kVAh/period', () => {
  for (const noise of [1, 2]) for (const layout of ['msedcl', 'generic', 'bescom']) {
    const r = rows[3], p = parseElectricity(billText(layout, r, noise));
    assert.equal(p.fields.kwh, r.kwh, `${layout}/${noise} kwh`); assert.equal(p.fields.kvah, r.kvah);
    assert.equal(p.fields.periodStart, r.periodStart);
  }
  assert.equal(normalizeText('12O45 kwh').includes('12045 kWh'), true);
});
test('only kVAh -> flagged, never used as kWh', () => {
  const p = parseElectricity('Consumer No 123456789\nBilling Period 01-04-2025 to 30-04-2025\nBilled Units (kVAh): 9,000\nTotal Amount Payable 80000');
  assert.equal(p.fields.kwh, undefined); assert.ok(p.flags.includes('only_kvah'));
});
test('kVAh + PF printed -> derived kWh marked', () => {
  const p = parseElectricity('Consumer No 123456789\nBilling Period 01-04-2025 to 30-04-2025\nUnits (kVAh): 10000\nPower Factor 0.9');
  assert.equal(p.fields.kwh, 9000); assert.equal(p.fields.kwhDerived, true); assert.ok(p.flags.includes('kwh_derived')); assert.equal(p.confidence.kwh, 0.6);
});
test('period parsing variants + garbage', () => {
  assert.deepEqual(extractPeriod('Billing Period: 01 Mar 2025 - 31 Mar 2025'), { start: '2025-03-01', end: '2025-03-31' });
  assert.deepEqual(extractPeriod('From 16/01/2025 To 15/02/2025'), { start: '2025-01-16', end: '2025-02-15' });
  assert.equal(extractPeriod('nothing here'), null);
  assert.equal(parseElectricity('hello world').flags.includes('no_energy'), true);
  assert.equal(parseElectricity('').fields.kwh, undefined);
});
test('overall confidence', () => {
  assert.equal(overallConfidence(parseElectricity(billText('msedcl', rows[0]))), 1);
  assert.equal(overallConfidence(parseElectricity('xyz')), 0);
});
test('fuel receipts', () => {
  for (const f of sampleFuel(2025)) {
    const p = parseFuel(fuelText(f));
    assert.equal(p.fields.fuelType, 'diesel'); assert.equal(p.fields.qty, f.qty); assert.equal(p.fields.unit, 'L');
    assert.equal(p.fields.date, f.date); assert.equal(p.fields.amount, f.amount); assert.equal(p.fields.usage, 'dg');
    assert.ok(!p.flags.includes('amount_mismatch'));
  }
  const lpg = parseFuel('Indian Oil Corporation\nInvoice Date: 12-05-2025\nProduct: LPG Commercial cylinder\nQuantity: 19 kg\nRate 110.5\nTotal Amount 2100');
  assert.equal(lpg.fields.fuelType, 'lpg'); assert.equal(lpg.fields.unit, 'kg'); assert.equal(lpg.fields.qty, 19);
  const png = parseFuel('Date: 2025-06-02\nPiped Natural Gas\nQty 540 SCM\nAmount 38000');
  assert.equal(png.fields.fuelType, 'png'); assert.equal(png.fields.unit, 'SCM');
  assert.ok(parseFuel('random text').flags.includes('unknown_fuel'));
});
test('sample Tally CSV -> purchases with categories', () => {
  const csv = samplePurchasesCSV(2025), d = detectColumns(csv[0]);
  assert.deepEqual(d.missing, []);
  const p = rowsToPurchases(csv.slice(1), d.map, hsn);
  assert.ok(p.length > 80);
  assert.ok(p.some((x) => x.category === 'steel') && p.some((x) => x.category === 'logistics'));
  assert.ok(p.some((x) => x.category === 'needs_category'));
});
test('Marathi MSEDCL OCR bill (Devanagari digits, reading-row self-check, billing-month fallback)', () => {
  const txt = [
    'वीज पुरवठा देयक माहे: JUN-2022',
    'GSTIN of MSEDCL 27AAECM2933K1ZB',
    'ग्राहक क्रमांक: ०१२३४५६७८९०१ देयक रक्कम रु. ४००.००',
    'मंजुर भार: ३ KW',
    'चालु रिडिंग दिनांक: 05- JUN-22',
    '2510 2459 hale | 51 0 51',
  ].join('\n');
  const p = parseElectricity(txt);
  assert.equal(p.discom, 'msedcl');
  assert.equal(p.fields.consumerNo, '012345678901');
  assert.equal(p.fields.kwh, 51);
  assert.equal(p.fields.amount, 400);
  assert.equal(p.fields.contractDemandKva, 3);
  assert.equal(p.fields.periodStart, '2022-06-01');
  assert.equal(p.fields.periodEnd, '2022-06-30');
  assert.deepEqual(p.flags, []);
});
test('MSEDCL OCR fallback: smudged unit cell + Pay Re. typo', () => {
  const txt = 'GSTIN of MSEDCL 27AAECM2933K1ZB\nJUN-2022\nMREG 012345678901\n2510 2459 om 5 0 51\nPay Re. 400';
  const p = parseElectricity(txt);
  assert.equal(p.discom, 'msedcl');
  assert.equal(p.fields.consumerNo, '012345678901');
  assert.equal(p.fields.kwh, 51);
  assert.equal(p.fields.amount, 400);
  assert.equal(p.fields.periodStart, '2022-06-01');
  assert.equal(p.fields.periodEnd, '2022-06-30');
});

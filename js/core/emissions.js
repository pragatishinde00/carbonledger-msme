import { parseISO, prorate, fyMonths, normUnit, baseUnitForFuel } from './units.js';

export const round = (n, d = 3) => { const k = 10 ** d; return Math.round((n + Number.EPSILON) * k) / k; };

/** Look up a factor object from a factor-set (version) by key. */
export function getFactor(factorSet, key) {
  const f = factorSet.factors[key];
  if (!f) throw new Error('Missing emission factor: ' + key);
  return f;
}

/** Scope 2: ACTIVE kWh x grid factor. kVAh is never used. */
export function scope2Kg(kwh, gridFactor) { return kwh * gridFactor; }
/** Scope 1: base-unit fuel quantity x factor. */
export function scope1Kg(qty, factor) { return qty * factor; }
/** Scope 3 cat 1: activity-based preferred, spend-based fallback. */
export function scope3Kg({ qtyKg, spend }, matFactor, spendFactor) {
  if (Number.isFinite(qtyKg) && qtyKg > 0 && matFactor > 0) return { kg: qtyKg * matFactor, method: 'activity' };
  if (Number.isFinite(spend) && spend > 0) return { kg: spend * spendFactor, method: 'spend' };
  return { kg: 0, method: 'none' };
}

/** Resolve the ACTIVE kWh of an electricity record, enforcing the India bill rule. */
export function resolveKwh(rec) {
  const kwh = Number(rec.kwh);
  if (Number.isFinite(kwh) && kwh > 0) return { kwh, quality: 'measured' };
  const kvah = Number(rec.kvah), pf = Number(rec.pf);
  if (Number.isFinite(kvah) && kvah > 0 && Number.isFinite(pf) && pf > 0 && pf <= 1) return { kwh: kvah * pf, quality: 'estimated', derived: true };
  return { kwh: 0, quality: 'none', flag: Number(rec.kvah) > 0 ? 'only_kvah' : 'no_energy' };
}

/**
 * Full footprint for a financial year.
 * input: {fy, factorSet, electricity[], fuel[], purchases[], revenue (INR), output}
 * Records may carry {id, docId, docName, hash}.
 */
export function computeFootprint(input) {
  const { fy, factorSet } = input;
  const months = fyMonths(fy);
  const mi = new Map(months.map((m, i) => [m, i]));
  const monthly = months.map((m) => ({ ym: m, s1: 0, s2: 0, s3: 0, kwh: 0, kvah: 0, dgLitres: 0 }));
  const items = [], flags = [];
  const bySource = {}, byMaterial = {}, byMeter = {};
  const q = { measured: 0, estimated: 0, spend: 0 };
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const gridF = getFactor(factorSet, 'grid_in').value;

  const monthsWithElec = new Set();
  for (const r of input.electricity || []) {
    const parts = prorate(r.periodStart, r.periodEnd);
    if (!parts.length) { flags.push({ type: 'bad_period', id: r.id }); continue; }
    const res = resolveKwh(r);
    if (res.flag) { flags.push({ type: res.flag, id: r.id, meter: r.meter }); continue; }
    if (res.derived) flags.push({ type: 'derived_kwh', id: r.id });
    if (Number(r.pf) > 0 && Number(r.pf) < 0.95) flags.push({ type: 'low_pf', id: r.id, pf: Number(r.pf) });
    for (const p of parts) {
      if (!mi.has(p.ym)) continue;
      const kwh = res.kwh * p.fraction, kg = scope2Kg(kwh, gridF), i = mi.get(p.ym);
      monthly[i].s2 += kg; monthly[i].kwh += kwh; monthly[i].kvah += (Number(r.kvah) || 0) * p.fraction;
      monthsWithElec.add(p.ym);
      q[res.quality] += kg;
      add(bySource, 'Grid electricity', kg); add(byMeter, r.meter || 'Main meter', kg);
      items.push({ id: r.id, scope: 2, source: 'Grid electricity', meter: r.meter || 'Main meter', ym: p.ym, qty: kwh, unit: 'kWh', factorKey: 'grid_in', factor: gridF, kg, quality: res.quality, docId: r.docId, docName: r.docName, hash: r.hash, formula: `${round(kwh, 2)} kWh × ${gridF} kgCO2e/kWh = ${round(kg, 2)} kg` });
    }
  }

  for (const r of input.fuel || []) {
    const t = parseISO(r.date); if (t == null) { flags.push({ type: 'bad_date', id: r.id }); continue; }
    const n = normUnit(r.qty, r.unit);
    if (!n || n.qty <= 0) { flags.push({ type: 'bad_quantity', id: r.id }); continue; }
    const key = 'fuel_' + r.fuelType;
    if (!factorSet.factors[key]) { flags.push({ type: 'unknown_fuel', id: r.id }); continue; }
    if (n.unit !== baseUnitForFuel[r.fuelType]) { flags.push({ type: 'unit_mismatch', id: r.id }); continue; }
    const m = new Date(t).toISOString().slice(0, 7); if (!mi.has(m)) continue;
    const f = getFactor(factorSet, key).value, kg = scope1Kg(n.qty, f);
    monthly[mi.get(m)].s1 += kg;
    if (r.fuelType === 'diesel' && r.usage === 'dg') monthly[mi.get(m)].dgLitres += n.qty;
    q.measured += kg; add(bySource, r.fuelType, kg);
    items.push({ id: r.id, scope: 1, source: r.fuelType, ym: m, qty: n.qty, unit: n.unit, factorKey: key, factor: f, kg, quality: 'measured', docId: r.docId, docName: r.docName, hash: r.hash, formula: `${round(n.qty, 2)} ${n.unit} × ${f} kgCO2e/${n.unit} = ${round(kg, 2)} kg` });
  }

  for (const r of input.purchases || []) {
    const t = parseISO(r.date); if (t == null) { flags.push({ type: 'bad_date', id: r.id }); continue; }
    const m = new Date(t).toISOString().slice(0, 7); if (!mi.has(m)) continue;
    const cat = r.category; if (!cat || cat === 'needs_category') { flags.push({ type: 'needs_category', id: r.id }); continue; }
    const mf = factorSet.factors['mat_' + cat], sf = factorSet.factors['spend_' + cat];
    if (!mf || !sf) { flags.push({ type: 'unknown_category', id: r.id }); continue; }
    const nq = normUnit(r.qty, r.unit);
    const qtyKg = nq && nq.unit === 'kg' ? nq.qty : NaN;
    const res = scope3Kg({ qtyKg, spend: Number(r.value) }, mf.value, sf.value);
    if (res.method === 'none') continue;
    monthly[mi.get(m)].s3 += res.kg;
    q[res.method === 'activity' ? 'measured' : 'spend'] += res.kg;
    add(byMaterial, cat, res.kg); add(bySource, 'purchased ' + cat, res.kg);
    items.push({ id: r.id, scope: 3, source: 'purchased ' + cat, material: cat, ym: m, qty: res.method === 'activity' ? qtyKg : Number(r.value), unit: res.method === 'activity' ? 'kg' : 'INR', factorKey: (res.method === 'activity' ? 'mat_' : 'spend_') + cat, factor: res.method === 'activity' ? mf.value : sf.value, kg: res.kg, quality: res.method === 'activity' ? 'measured' : 'spend', method: res.method, docId: r.docId, docName: r.docName, hash: r.hash,
      formula: res.method === 'activity' ? `${round(qtyKg, 2)} kg × ${mf.value} = ${round(res.kg, 2)} kg` : `₹${round(Number(r.value), 0)} × ${sf.value} = ${round(res.kg, 2)} kg` });
  }

  const missingMonths = months.filter((m) => !monthsWithElec.has(m));
  if (missingMonths.length && monthsWithElec.size) flags.push({ type: 'missing_months', months: missingMonths });

  const tot = (k) => monthly.reduce((a, x) => a + x[k], 0);
  const s1 = tot('s1'), s2 = tot('s2'), s3 = tot('s3'), total = s1 + s2 + s3;
  const qs = q.measured + q.estimated + q.spend;
  const dq = qs > 0 ? Math.round(((q.measured * 1 + q.estimated * 0.6 + q.spend * 0.3) / qs) * 100) : 0;
  const revLakh = Number(input.revenue) / 1e5, out = Number(input.output);
  return {
    fy, factorVersion: factorSet.id, months, monthly,
    scope1Kg: s1, scope2Kg: s2, scope3Kg: s3, totalKg: total,
    scope1T: s1 / 1000, scope2T: s2 / 1000, scope3T: s3 / 1000, totalT: total / 1000,
    intensityPerLakh: revLakh > 0 ? total / 1000 / revLakh : null,
    intensityPerUnit: out > 0 ? total / out : null,
    bySource, byMaterial, byMeter, items, flags,
    dataQuality: { score: dq, measuredKg: q.measured, estimatedKg: q.estimated, spendKg: q.spend },
    completeness: Math.round((monthsWithElec.size / 12) * 100),
    monthsWithElectricity: monthsWithElec.size,
  };
}

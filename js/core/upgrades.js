import { npv, irr, cashflows, paybackMonths, macPerTonne } from './finance.js';
import { apfcKvar, detectLowPf, detectHeavyDg, detectPeak, solarSizeKw } from './detectors.js';
import { prorate } from './units.js';

export const ORDER = ['led', 'air', 'motors', 'vfd', 'tod', 'dgshift', 'apfc', 'swh', 'whr', 'solar', 'resco'];

/** Build annualised context from records. */
export function buildContext({ elec = [], fuel = [], company = {}, assumptions, gridFactor, fuelFactors = {}, overrides = {} }) {
  const g = { ...assumptions.global, ...overrides };
  let days = 0;
  for (const r of elec) { const p = prorate(r.periodStart, r.periodEnd); days += p.reduce((a, x) => a + x.days, 0); }
  const k = days > 0 ? 365 / days : 1;
  const kwh = elec.reduce((a, r) => a + (Number(r.kwh) || 0), 0) * k;
  const cost = elec.reduce((a, r) => a + (Number(r.amount) || 0), 0) * k;
  const tariff = overrides.tariff || (kwh > 0 ? cost / kwh : 8);
  const fuelAnnual = {};
  for (const f of fuel) { const o = (fuelAnnual[f.fuelType] ||= { qty: 0, cost: 0 }); o.qty += Number(f.qty) || 0; o.cost += Number(f.amount) || 0; }
  const state = company.state || 'default';
  const yieldKw = assumptions.solarYieldKwhPerKwYear[state] || assumptions.solarYieldKwhPerKwYear.default;
  const lowPf = detectLowPf(elec, g.targetPf);
  const dieselPrice = overrides.dieselPrice || (fuelAnnual.diesel && fuelAnnual.diesel.qty > 0 ? fuelAnnual.diesel.cost / fuelAnnual.diesel.qty : 92);
  const dg = detectHeavyDg(elec, fuel, dieselPrice, tariff, g.dgKwhPerLitre);
  const peak = detectPeak(elec);
  return { g, k, days, annualKwh: kwh, annualCost: cost, tariff, avgKw: kwh / g.operatingHours, state, yieldKw, lowPf, dg, peak, dieselPrice, fuelAnnual, gridFactor, fuelFactors, roofKw: overrides.solarKw ? overrides.solarKw : null, solarKw: overrides.solarKw || null, penaltyPerYear: lowPf.found ? lowPf.penaltyPerYear * (12 / 12) : 0, annualisation: k };
}

const ex = (def, id) => ({ id, name: def.name, confidence: def.confidence, source: def.source, life: def.life });

/** Evaluate one upgrade given mutable state {remainingKwh}. Returns result or null if N/A. */
export function evaluateOne(id, ctx, assumptions, state) {
  const def = assumptions.upgrades[id]; if (!def) return null;
  const rem = state.remainingKwh, gf = ctx.gridFactor, o = ex(def, id);
  let capex = 0, saveInr = 0, saveKg = 0, kwhSaved = 0, extra = {};
  if (def.kind === 'efficiency') {
    kwhSaved = rem * def.applicableShare * def.savingPct;
    capex = ctx.avgKw * (rem / Math.max(ctx.annualKwh, 1)) * def.applicableShare * def.capexPerKw;
    saveInr = kwhSaved * ctx.tariff; saveKg = kwhSaved * gf;
  } else if (def.kind === 'solar' || def.kind === 'resco') {
    const kw = ctx.solarKw != null ? ctx.solarKw : solarSizeKw(rem, ctx.yieldKw);
    const gen = Math.min(kw * ctx.yieldKw, rem * 0.95);
    kwhSaved = gen; capex = kw * def.capexPerKw; extra = { kw };
    saveInr = def.kind === 'solar' ? gen * ctx.tariff : gen * Math.max(0, ctx.tariff - def.ppaRate);
    saveKg = gen * gf;
    if (kw <= 0 || gen <= 0) return null;
  } else if (def.kind === 'apfc') {
    if (!ctx.lowPf.found) return null;
    const kvar = apfcKvar(ctx.lowPf.kw, ctx.lowPf.avgPf, ctx.g.targetPf);
    capex = kvar * def.capexPerKvar; saveInr = ctx.penaltyPerYear; extra = { kvar };
  } else if (def.kind === 'dgshift') {
    if (!ctx.dg.found) return null;
    const dgk = ctx.dg.dgKwh * ctx.annualisation;
    const shift = dgk * def.shiftShare, litres = shift / ctx.g.dgKwhPerLitre;
    saveInr = shift * ctx.dg.extraCostPerKwh;
    saveKg = litres * (ctx.fuelFactors.diesel || 2.68) - shift * gf;
    capex = def.capexPerYear; extra = { shiftKwh: shift };
    state.remainingKwh += shift; // moves onto grid
  } else if (def.kind === 'fuel') {
    const fa = ctx.fuelAnnual[def.fuelType]; if (!fa || fa.qty <= 0) return null;
    const rate = fa.cost / fa.qty;
    saveInr = fa.qty * ctx.annualisation * def.savingPct * rate;
    saveKg = fa.qty * ctx.annualisation * def.savingPct * (ctx.fuelFactors[def.fuelType] || 0);
    capex = def.capex;
  } else if (def.kind === 'tod') {
    if (!ctx.peak.found) return null;
    const shift = ctx.peak.peakKwh * ctx.annualisation * def.shiftShare;
    saveInr = shift * (ctx.g.todSurcharge || 1.2); capex = def.capex;
  }
  if (!(saveInr > 0) && !(saveKg > 0)) return null;
  state.remainingKwh = Math.max(0, state.remainingKwh - (def.kind === 'dgshift' ? 0 : kwhSaved));
  const life = def.life, r = ctx.g.discountRate, esc = ctx.g.tariffEscalation;
  const opex = def.kind === 'solar' ? ctx.g.solarOpexPct : 0, deg = def.kind === 'solar' || def.kind === 'resco' ? ctx.g.degradation : 0;
  const cf = cashflows(capex, saveInr, life, esc, opex, deg);
  return { ...o, ...extra, capex, saveInr, saveKg, saveT: saveKg / 1000, kwhSaved,
    paybackMonths: paybackMonths(capex, saveInr), npv: npv(r, capex, saveInr, life, esc, opex, deg), irr: irr(cf),
    macPerT: macPerTonne(capex, saveInr, saveKg / 1000, life, r) };
}

/** Evaluate a chosen set sequentially (no double counting). Solar wins over RESCO if both ticked. */
export function evaluateSet(ids, ctx, assumptions) {
  let list = ORDER.filter((i) => ids.includes(i));
  if (list.includes('solar') && list.includes('resco')) list = list.filter((i) => i !== 'resco');
  const state = { remainingKwh: ctx.annualKwh }, results = [];
  for (const id of list) { const r = evaluateOne(id, ctx, assumptions, state); if (r) results.push(r); }
  const sum = (f) => results.reduce((a, r) => a + r[f], 0);
  const capex = sum('capex'), saveInr = sum('saveInr'), saveKg = sum('saveKg');
  return { results, capex, saveInr, saveKg, saveT: saveKg / 1000, paybackMonths: paybackMonths(capex, saveInr), npv: sum('npv'), kwhSaved: sum('kwhSaved') };
}

/** Standalone ranking: each upgrade evaluated alone, ranked by NPV then payback. */
export function rankAll(ctx, assumptions) {
  const out = [];
  for (const id of ORDER) { const r = evaluateOne(id, ctx, assumptions, { remainingKwh: ctx.annualKwh }); if (r) out.push(r); }
  return out.sort((a, b) => b.npv - a.npv || a.paybackMonths - b.paybackMonths);
}

/** Project emissions: baseline total vs after reductions. */
export function projectEmissions(baselineKg, saveKg, years = 10) {
  return Array.from({ length: years + 1 }, (_, y) => ({ year: y, baseline: baselineKg, reduced: Math.max(0, baselineKg - (y > 0 ? saveKg : 0)) }));
}


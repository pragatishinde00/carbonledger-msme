// Pure financial helpers.
export function npv(rate, capex, annualSaving, years, escalation = 0, opexPct = 0, degradation = 0) {
  let v = -capex;
  for (let t = 1; t <= years; t++) {
    const s = annualSaving * Math.pow(1 + escalation, t - 1) * Math.pow(1 - degradation, t - 1) - capex * opexPct;
    v += s / Math.pow(1 + rate, t);
  }
  return v;
}
export function cashflows(capex, annualSaving, years, escalation = 0, opexPct = 0, degradation = 0) {
  const cf = [-capex];
  for (let t = 1; t <= years; t++) cf.push(annualSaving * Math.pow(1 + escalation, t - 1) * Math.pow(1 - degradation, t - 1) - capex * opexPct);
  return cf;
}
export function irr(cf) {
  const f = (r) => cf.reduce((a, c, t) => a + c / Math.pow(1 + r, t), 0);
  let lo = -0.99, hi = 10;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (f(lo) * f(mid) <= 0) hi = mid; else lo = mid; }
  return (lo + hi) / 2;
}
export const paybackMonths = (capex, annualSaving) => (annualSaving > 0 ? (capex / annualSaving) * 12 : Infinity);
/** Marginal abatement cost: levelised Rs per tCO2e (negative = saves money). */
export function macPerTonne(capex, annualSaving, annualTonnes, years, rate) {
  if (!(annualTonnes > 0)) return null;
  let pvT = 0; for (let t = 1; t <= years; t++) pvT += annualTonnes / Math.pow(1 + rate, t);
  const pvS = npv(rate, 0, annualSaving, years);
  return (capex - pvS) / pvT;
}

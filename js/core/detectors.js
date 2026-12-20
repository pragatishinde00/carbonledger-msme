import { parseISO } from './units.js';
// Pure detectors on electricity records. Each returns {found, ...numbers}.

export const tanPhi = (pf) => Math.tan(Math.acos(pf));
/** APFC size in kVAR = kW x (tan(phi1) - tan(phi2)) */
export function apfcKvar(kw, pf1, pf2 = 0.99) { return pf1 >= pf2 ? 0 : kw * (tanPhi(pf1) - tanPhi(pf2)); }

const annualise = (sum, months) => (months > 0 ? (sum / months) * 12 : 0);

export function detectLowPf(elec, targetPf = 0.99) {
  const low = elec.filter((r) => Number(r.pf) > 0 && Number(r.pf) < 0.95);
  if (!low.length) return { found: false };
  const penalty = elec.reduce((a, r) => a + (Number(r.pfPenalty) || 0), 0);
  const avgPf = low.reduce((a, r) => a + Number(r.pf), 0) / low.length;
  const kw = Math.max(...low.map((r) => (Number(r.maxDemandKva) || 0) * Number(r.pf)));
  return { found: true, months: low.length, avgPf, penaltyPerYear: annualise(penalty, elec.length), kw, kvar: apfcKvar(kw, avgPf, targetPf) };
}
export function detectHeavyDg(elec, fuel, dieselPrice, gridRate, dgKwhPerL = 3) {
  const dgUnits = elec.reduce((a, r) => a + (Number(r.dgUnits) || 0), 0);
  const dgLitres = fuel.filter((f) => f.fuelType === 'diesel' && f.usage === 'dg').reduce((a, f) => a + (Number(f.qty) || 0), 0);
  const kwh = dgUnits > 0 ? dgUnits : dgLitres * dgKwhPerL;
  const gridKwh = elec.reduce((a, r) => a + (Number(r.kwh) || 0), 0);
  const share = kwh + gridKwh > 0 ? kwh / (kwh + gridKwh) : 0;
  const dgCost = dieselPrice / dgKwhPerL;
  return { found: share > 0.05 && dgCost > gridRate, dgKwh: kwh, share, dgCostPerKwh: dgCost, gridRate, extraCostPerKwh: dgCost - gridRate };
}
export function detectPeak(elec) {
  const peak = elec.reduce((a, r) => a + (Number(r.todPeakUnits) || 0), 0), kwh = elec.reduce((a, r) => a + (Number(r.kwh) || 0), 0);
  const share = kwh > 0 ? peak / kwh : 0;
  return { found: share > 0.2, peakKwh: peak, share };
}
export function detectContractDemand(elec) {
  const rows = elec.filter((r) => Number(r.contractDemandKva) > 0 && Number(r.maxDemandKva) > 0);
  if (!rows.length) return { found: false };
  const contract = Math.max(...rows.map((r) => Number(r.contractDemandKva))), maxSeen = Math.max(...rows.map((r) => Number(r.maxDemandKva)));
  return { found: maxSeen < 0.75 * contract, contract, maxSeen, suggested: Math.ceil((maxSeen * 1.1) / 5) * 5 };
}
export function detectBaseLoad(elec) {
  const k = elec.map((r) => Number(r.kwh)).filter((x) => x > 0);
  if (k.length < 3) return { found: false };
  const min = Math.min(...k), avg = k.reduce((a, b) => a + b, 0) / k.length;
  return { found: min / avg > 0.6, ratio: min / avg };
}
export function solarSizeKw(annualKwh, yieldPerKw, roofKw = Infinity, offset = 0.8) {
  return Math.max(0, Math.min(roofKw, (annualKwh * offset) / yieldPerKw));
}

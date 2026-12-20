// Rule-based fuel invoice parser. Pure.
import { toISODate } from '../core/csv.js';
import { normalizeText } from './electricity.js';

const NUM = '([0-9][0-9,]*(?:\\.[0-9]+)?)';
const num = (s) => { const n = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };

const FUELS = [
  ['diesel', /\b(hsd|high\s*speed\s*diesel|diesel)\b/i, 'L'],
  ['petrol', /\b(petrol|motor\s*spirit|\bms\b|gasoline)\b/i, 'L'],
  ['furnace_oil', /\b(furnace\s*oil|\bf\.?o\.?\b|ldo|light\s*diesel)\b/i, 'L'],
  ['lpg', /\b(lpg|liquefied\s*petroleum|propane)\b/i, 'kg'],
  ['png', /\b(png|piped\s*natural|natural\s*gas|\bscm\b|cng)\b/i, 'SCM'],
  ['coal', /\b(coal|lignite|coke)\b/i, 'kg'],
];
const VENDORS = /(indian\s*oil|iocl|bharat\s*petroleum|bpcl|hindustan\s*petroleum|hpcl|reliance|nayara|shell|mahanagar\s*gas|adani\s*(?:total\s*)?gas|indraprastha|gujarat\s*gas|[A-Z][A-Za-z&. ]{3,30}(?:petroleum|fuels?|energy|gas|enterprises|traders))/i;

export function parseFuel(rawText) {
  const text = normalizeText(rawText);
  const fields = {}, confidence = {}, flags = [];
  let best = null;
  for (const [type, re] of FUELS) { const m = re.exec(text); if (m && (!best || m.index < best.i)) best = { type, i: m.index }; }
  if (best) { fields.fuelType = best.type; confidence.fuelType = 1; } else flags.push('unknown_fuel');
  const defUnit = best ? FUELS.find((f) => f[0] === best.type)[2] : null;

  const q = new RegExp(`(?:qty|quantity|volume|dispensed|net\\s*qty)[^\\d\\n]{0,20}${NUM}\\s*(l\\b|ltrs?|litres?|liters?|kl|kg|kgs|scm|m3|tonnes?|mt)?`, 'i').exec(text)
    || new RegExp(`${NUM}\\s*(ltrs?|litres?|liters?|kgs?|scm)\\b`, 'i').exec(text);
  if (q) { fields.qty = num(q[1]); fields.unit = (q[2] || defUnit || '').replace(/^l$/i, 'L').replace(/ltrs?|litres?|liters?/i, 'L').replace(/kgs/i, 'kg').toUpperCase().replace('KG', 'kg'); confidence.qty = 1; if (!q[2]) confidence.qty = 0.7; }
  if (fields.unit === 'SCM' || fields.unit === 'scm') fields.unit = 'SCM';
  const rate = new RegExp(`(?:rate|price)[^\\d\\n]{0,25}${NUM}`, 'i').exec(text); if (rate) { fields.rate = num(rate[1]); confidence.rate = 1; }
  const amt = new RegExp(`(?:total\\s*amount|net\\s*amount|amount\\s*payable|grand\\s*total|total|amount)[^\\d\\n]{0,20}${NUM}`, 'i').exec(text); if (amt) { fields.amount = num(amt[1]); confidence.amount = 1; }
  const dt = /(?:date|dated|inv(?:oice)?\s*date)[^\d\n]{0,10}(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ -][A-Za-z]{3}[a-z]*[ ,-]*\d{2,4})/i.exec(text);
  const d = dt ? toISODate(dt[1]) : null; if (d) { fields.date = d; confidence.date = 1; } else flags.push('no_date');
  const v = VENDORS.exec(text); if (v) { fields.vendor = v[1].trim(); confidence.vendor = 0.8; }
  if (fields.qty == null) flags.push('no_quantity');
  if (fields.qty != null && fields.rate != null && fields.amount != null && Math.abs(fields.qty * fields.rate - fields.amount) > Math.max(5, fields.amount * 0.03)) flags.push('amount_mismatch');
  if (/\b(dg|generator|genset)\b/i.test(text)) fields.usage = 'dg';
  return { fields, confidence, flags };
}
export function overallFuelConfidence(p) {
  const need = ['fuelType', 'qty', 'date', 'amount']; return need.filter((k) => p.fields[k] != null).length / need.length;
}

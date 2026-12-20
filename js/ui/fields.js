// Field definitions shared by review, manual entry and record editing.
import { esc } from './dom.js?v=20261220b';
import { t } from './i18n.js?v=20261220b';

export const FIELDS = {
  electricity: [
    ['consumerNo', 'Consumer no.', 'text'], ['meter', 'Meter', 'text'], ['periodStart', 'Period start', 'date'], ['periodEnd', 'Period end', 'date'],
    ['kwh', 'Active energy (kWh)', 'number', 'This is the number used for carbon'], ['kvah', 'Apparent energy (kVAh)', 'number', 'Not used for carbon'], ['pf', 'Power factor', 'number'],
    ['maxDemandKva', 'Max demand (kVA)', 'number'], ['contractDemandKva', 'Contract demand (kVA)', 'number'], ['todPeakUnits', 'Peak / ToD units (kWh)', 'number'],
    ['energyCharges', 'Energy charges (₹)', 'number'], ['demandCharges', 'Demand charges (₹)', 'number'], ['pfPenalty', 'PF penalty (₹)', 'number'], ['amount', 'Total bill (₹)', 'number'], ['dgUnits', 'DG units (kWh)', 'number'],
  ],
  fuel: [
    ['fuelType', 'Fuel', 'select', '', ['diesel', 'petrol', 'lpg', 'png', 'coal', 'furnace_oil']], ['date', 'Date', 'date'], ['vendor', 'Vendor', 'text'], ['qty', 'Quantity', 'number'],
    ['unit', 'Unit', 'select', '', ['L', 'kg', 'SCM', 'kL', 'tonne']], ['rate', 'Rate (₹/unit)', 'number'], ['amount', 'Amount (₹)', 'number'], ['usage', 'Used for', 'select', '', ['', 'dg', 'process', 'vehicle']],
  ],
  purchase: [
    ['date', 'Date', 'date'], ['party', 'Supplier', 'text'], ['item', 'Item', 'text'], ['hsn', 'HSN/SAC', 'text'], ['qty', 'Quantity', 'number'], ['unit', 'Unit', 'text'], ['value', 'Taxable value (₹)', 'number'],
    ['category', 'Material category', 'select', '', ['needs_category', 'steel', 'aluminium', 'copper', 'plastics', 'paper', 'chemicals', 'cement', 'glass', 'rubber', 'textiles', 'electronics', 'logistics', 'other']],
  ],
};
export const NUMERIC = new Set(['kwh', 'kvah', 'pf', 'maxDemandKva', 'contractDemandKva', 'todPeakUnits', 'energyCharges', 'demandCharges', 'pfPenalty', 'amount', 'dgUnits', 'qty', 'rate', 'value']);

export function confBadge(c) {
  if (c == null) return `<span class="badge">${t('conf.none', 'not found')}</span>`;
  if (c >= 0.95) return `<span class="badge ok">${t('conf.high', 'sure')}</span>`;
  return `<span class="badge warn">${t('conf.check', 'please check')}</span>`;
}
export function fieldsForm(kind, values = {}, conf = {}, prefix = 'f') {
  return `<div class="form-grid">${FIELDS[kind].map(([k, label, type, hint, opts]) => {
    const id = `${prefix}-${k}`, v = values[k] ?? '';
    const input = type === 'select' ? `<select id="${id}" name="${k}">${opts.map((o) => `<option value="${o}" ${String(o) === String(v) ? 'selected' : ''}>${esc(o || '—')}</option>`).join('')}</select>` : `<input id="${id}" name="${k}" type="${type}" ${type === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(v)}">`;
    return `<div class="field"><label for="${id}">${esc(t('fld.' + k, label))} ${Object.keys(conf).length || prefix.startsWith('r') ? confBadge(conf[k]) : ''}</label>${input}${hint ? `<span class="hint">${esc(t('fldh.' + k, hint))}</span>` : ''}</div>`;
  }).join('')}</div>`;
}
export function readForm(root, kind, prefix = 'f') {
  const o = {};
  for (const [k, , type] of FIELDS[kind]) {
    const el = root.querySelector(`#${prefix}-${k}`); if (!el) continue; const val = el.value.trim();
    if (type === 'number') o[k] = val === '' ? null : Number(val); else o[k] = val;
  }
  return o;
}
export function validate(kind, o) {
  const errs = [];
  if (kind === 'electricity') {
    if (!o.periodStart || !o.periodEnd) errs.push(t('val.period', 'Enter the billing period.'));
    else if (o.periodEnd < o.periodStart) errs.push(t('val.periodorder', 'Period end is before start.'));
    if (!(o.kwh > 0) && !(o.kvah > 0)) errs.push(t('val.energy', 'Enter kWh (active energy).'));
    for (const k of ['kwh', 'kvah', 'amount']) if (o[k] != null && o[k] < 0) errs.push(t('val.neg', 'Values cannot be negative.'));
    if (o.pf != null && (o.pf <= 0 || o.pf > 1)) errs.push(t('val.pf', 'Power factor must be between 0 and 1.'));
  } else if (kind === 'fuel') {
    if (!o.date) errs.push(t('val.date', 'Enter the date.')); if (!(o.qty > 0)) errs.push(t('val.qty', 'Quantity must be more than zero.'));
  } else if (kind === 'purchase') { if (!o.date) errs.push(t('val.date', 'Enter the date.')); if (!(o.value > 0) && !(o.qty > 0)) errs.push(t('val.qty', 'Quantity must be more than zero.')); }
  return [...new Set(errs)];
}

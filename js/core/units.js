// Pure date + unit helpers. No DOM, no storage.
export const pad = (n) => String(n).padStart(2, '0');

export function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(t);
  if (d.getUTCMonth() !== +m[2] - 1) return null; // invalid like 02-31
  return t;
}
export const DAY = 86400000;
export const ym = (t) => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`; };

/** Months of an Indian financial year. fy = starting year (2025 => Apr 2025 - Mar 2026). */
export function fyMonths(fy) {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const m = 3 + i; // April = index 3
    out.push(`${fy + Math.floor(m / 12)}-${pad((m % 12) + 1)}`);
  }
  return out;
}
export const fyLabel = (fy) => `FY ${fy}-${String(fy + 1).slice(2)}`;
export function fyOfDate(iso) {
  const t = parseISO(iso); if (t == null) return null;
  const d = new Date(t); return d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
}

/**
 * Split an inclusive date range across calendar months by days.
 * Returns [{ym, days, fraction}] ; fraction sums to 1. Returns [] for invalid ranges.
 */
export function prorate(startISO, endISO) {
  const s = parseISO(startISO), e = parseISO(endISO);
  if (s == null || e == null || e < s) return [];
  const total = Math.round((e - s) / DAY) + 1;
  const map = new Map();
  for (let t = s; t <= e; t += DAY) { const k = ym(t); map.set(k, (map.get(k) || 0) + 1); }
  return [...map].map(([k, days]) => ({ ym: k, days, fraction: days / total }));
}

const FUEL_UNITS = { l: ['L', 1], ltr: ['L', 1], litre: ['L', 1], litres: ['L', 1], liter: ['L', 1], liters: ['L', 1], kl: ['L', 1000], scm: ['SCM', 1], m3: ['SCM', 1], kg: ['kg', 1], kgs: ['kg', 1], tonne: ['kg', 1000], tonnes: ['kg', 1000], t: ['kg', 1000], mt: ['kg', 1000], ton: ['kg', 1000] };
/** Normalise a quantity to base unit (L / SCM / kg). Returns {qty, unit} or null. */
export function normUnit(qty, unit) {
  const k = String(unit || '').trim().toLowerCase().replace(/\.$/, '');
  const hit = FUEL_UNITS[k]; const q = Number(qty);
  if (!hit || !Number.isFinite(q)) return null;
  return { qty: q * hit[1], unit: hit[0] };
}
export const baseUnitForFuel = { diesel: 'L', petrol: 'L', furnace_oil: 'L', lpg: 'kg', coal: 'kg', png: 'SCM' };
export const kgToT = (kg) => kg / 1000;

/** Indian number formatting: 12,34,567.89 */
export function inr(n, digits = 0) {
  if (!Number.isFinite(n)) return '—';
  const neg = n < 0 ? '-' : ''; const [i, f] = Math.abs(n).toFixed(digits).split('.');
  let head = i, tail = '';
  if (i.length > 3) { tail = ',' + i.slice(-3); head = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ','); }
  return neg + head + tail + (f ? '.' + f : '');
}
export function rupees(n) {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e7) return `${s}₹${inr(a / 1e7, 2)} Cr`;
  if (a >= 1e5) return `${s}₹${inr(a / 1e5, 2)} L`;
  return `${s}₹${inr(a, 0)}`;
}

// HSN -> material category mapping and Tally/GST CSV column detection. Pure.
export function mapHsn(code, map) {
  const c = String(code || '').replace(/\D/g, '');
  if (!c) return 'needs_category';
  for (const len of [4, 2]) { const hit = map.prefixes[c.slice(0, len)]; if (hit) return hit; }
  return 'needs_category';
}
const SYN = {
  date: ['date', 'invoice date', 'voucher date', 'bill date', 'dt'],
  party: ['party', 'party name', 'supplier', 'vendor', 'particulars', 'name of supplier', 'ledger'],
  item: ['item', 'item name', 'description', 'product', 'item description', 'stock item', 'goods'],
  hsn: ['hsn', 'hsn/sac', 'hsn code', 'sac', 'hsn sac', 'hsn_code'],
  qty: ['qty', 'quantity', 'actual qty', 'billed qty'],
  unit: ['unit', 'uom', 'units'],
  value: ['taxable value', 'taxable amount', 'value', 'amount', 'basic value', 'assessable value', 'taxable'],
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Returns {map:{field:index}, missing:[field]} */
export function detectColumns(headers) {
  const hs = headers.map(norm), map = {}, used = new Set();
  for (const f of Object.keys(SYN)) {
    let idx = hs.findIndex((h, i) => !used.has(i) && SYN[f].includes(h));
    if (idx < 0) idx = hs.findIndex((h, i) => !used.has(i) && SYN[f].some((s) => s.length > 3 && h.includes(s)));
    if (idx >= 0) { map[f] = idx; used.add(idx); }
  }
  return { map, missing: Object.keys(SYN).filter((f) => !(f in map)) };
}
export function parseNumber(s) {
  if (typeof s === 'number') return s;
  const t = String(s ?? '').replace(/[₹,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  const n = parseFloat(t); return Number.isFinite(n) ? n : NaN;
}
/** dd/mm/yyyy | dd-mm-yyyy | yyyy-mm-dd | dd-Mon-yy -> ISO or null */
export function toISODate(s) {
  const t = String(s ?? '').trim(); let m;
  const mon = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const p = (n) => String(n).padStart(2, '0');
  const ok = (y, mo, d) => (mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate() ? `${y}-${p(mo)}-${p(d)}` : null);
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) return ok(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t))) { let y = +m[3]; if (y < 100) y += 2000; return ok(y, +m[2], +m[1]); }
  if ((m = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ ,-]*(\d{2,4})/.exec(t))) { let y = +m[3]; if (y < 100) y += 2000; return ok(y, mon[m[2].toLowerCase()], +m[1]); }
  return null;
}
export function rowsToPurchases(rows, map, hsnMap) {
  return rows.map((r) => {
    const g = (f) => (f in map ? r[map[f]] : '');
    const hsn = String(g('hsn') ?? '').trim();
    return { date: toISODate(g('date')), party: String(g('party') ?? '').trim(), item: String(g('item') ?? '').trim(), hsn, qty: parseNumber(g('qty')), unit: String(g('unit') ?? '').trim(), value: parseNumber(g('value')), category: mapHsn(hsn, hsnMap) };
  }).filter((p) => p.date && (Number.isFinite(p.value) || Number.isFinite(p.qty)));
}

// Deterministic sample data + generic bill layouts for the fictional MSME (pure; used by tests and the sample loader).
import { fyMonths } from '../core/units.js';

export const SAMPLE_COMPANY = {
  name: 'Sahyadri Precision Components Pvt Ltd', gstin: '27AAKCS4821M1ZQ', state: 'Maharashtra', discom: 'MSEDCL',
  sector: 'auto_parts', cluster: 'Pune auto-components (Chakan/Bhosari)', revenue: 184000000, output: 1250000, outputUnit: 'components', sample: true,
};

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const r2 = (n) => Math.round(n * 100) / 100;
const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const dmy = (iso) => iso.split('-').reverse().join('-');

export function sampleElectricity(fy = 2025) {
  const R = rng(42), out = [];
  fyMonths(fy).forEach((ym, i) => {
    const season = 1 + 0.12 * Math.sin(((i + 1) / 12) * Math.PI * 2 + 1);
    const kwh = Math.round(41000 * season * (0.94 + R() * 0.12));
    const pf = r2(0.89 + R() * 0.085);
    const kvah = Math.round(kwh / pf);
    const md = Math.round(172 + R() * 38), peak = Math.round(kwh * (0.2 + R() * 0.06));
    const energy = Math.round(kwh * 7.9), demand = 250 * 480;
    const penalty = pf < 0.95 ? Math.round(energy * (0.95 - pf) * 1.2) : 0;
    const dg = Math.round(300 + R() * 500);
    const amount = Math.round(energy + demand + penalty + kwh * 1.25 + 4200);
    out.push({ ym, periodStart: `${ym}-01`, periodEnd: `${ym}-${String(lastDay(ym)).padStart(2, '0')}`, consumerNo: '170012345678', meter: 'MTR-' + (84120 + i), kwh, kvah, pf, maxDemandKva: md, contractDemandKva: 250, energyCharges: energy, demandCharges: demand, pfPenalty: penalty, todPeakUnits: peak, dgUnits: dg, amount });
  });
  return out;
}

export function sampleFuel(fy = 2025) {
  const R = rng(7), out = [];
  fyMonths(fy).forEach((ym, i) => {
    const qty = Math.round(280 + R() * 320), rate = r2(89 + R() * 5 + i * 0.1);
    out.push({ date: `${ym}-${String(8 + Math.floor(R() * 15)).padStart(2, '0')}`, vendor: 'Pimpri Fuels & Energy', fuelType: 'diesel', qty, unit: 'L', rate, amount: Math.round(qty * rate), usage: 'dg' });
  });
  return out;
}

const PARTS = [
  ['MS steel sheet CR 2mm', '7209', 'kg', 118, [2500, 5200]], ['Aluminium die-cast ingot', '7601', 'kg', 245, [400, 900]], ['Copper wire 2.5 sq mm', '7408', 'kg', 780, [60, 140]],
  ['Nylon 66 granules', '3908', 'kg', 330, [200, 500]], ['Corrugated packaging box', '4819', 'kg', 62, [500, 1200]], ['Cutting oil / coolant', '2710', 'L', 210, [100, 300]],
  ['Rubber gasket sheet', '4008', 'kg', 190, [150, 400]], ['Transport & freight services', '9965', '', 1, [20000, 45000]], ['PCB control assembly', '8537', 'nos', 1450, [20, 60]], ['Misc consumables', '9999', 'nos', 120, [10, 50]],
];
export function samplePurchasesCSV(fy = 2025) {
  const R = rng(99), rows = [['Voucher Date', 'Party Name', 'Stock Item', 'HSN/SAC', 'Actual Qty', 'UOM', 'Taxable Value']];
  fyMonths(fy).forEach((ym) => {
    PARTS.forEach((p, k) => {
      if (R() < 0.2 && k > 4) return;
      const qty = Math.round(p[4][0] + R() * (p[4][1] - p[4][0])), val = Math.round(qty * p[3]);
      const day = String(2 + Math.floor(R() * 25)).padStart(2, '0');
      rows.push([`${day}/${ym.slice(5)}/${ym.slice(0, 4)}`, ['Chakan Metals', 'Bhosari Polymers', 'Western Packaging', 'Nashik Alloys'][k % 4], p[0], p[1], p[2] === '' ? '' : String(qty), p[2], String(val)]);
    });
  });
  return rows;
}

/** Bill layouts: different label wording per layout so parsers are really tested. */
export function billText(layout, r, noise = 0) {
  const d = (x) => dmy(x);
  const L = {
    msedcl: [
      'SAMPLE BILL - NOT AN OFFICIAL DOCUMENT', 'Maharashtra State Electricity Distribution Co. Ltd. (sample layout)', 'HT/LT Industrial Tax Invoice',
      `Consumer No: ${r.consumerNo}`, `Meter No: ${r.meter}`, `Billing Period: ${d(r.periodStart)} to ${d(r.periodEnd)}`,
      `Contract Demand (kVA): ${r.contractDemandKva}`, `Recorded Maximum Demand (kVA): ${r.maxDemandKva}`,
      `Billed Units (kWh): ${r.kwh.toLocaleString('en-IN')}`, `Billed Units (kVAh): ${r.kvah.toLocaleString('en-IN')}`, `Average Power Factor: ${r.pf}`,
      `Peak Hours Units (kWh): ${r.todPeakUnits}`, `Energy Charges: ${r.energyCharges.toLocaleString('en-IN')}.00`, `Demand Charges: ${r.demandCharges.toLocaleString('en-IN')}.00`,
      `Power Factor Penalty: ${r.pfPenalty}.00`, `DG Units: ${r.dgUnits}`, `Total Amount Payable: Rs. ${r.amount.toLocaleString('en-IN')}.00`,
    ],
    bescom: [
      'SAMPLE BILL - NOT AN OFFICIAL DOCUMENT', 'Bangalore Electricity Supply Company (sample layout)', `RR No: KAN${String(r.consumerNo).slice(-7)}`, `Meter Number: ${r.meter}`,
      `Bill Period From ${d(r.periodStart)} To ${d(r.periodEnd)}`, `Sanctioned Load kVA ${r.contractDemandKva}`, `Max Demand kVA: ${r.maxDemandKva}`,
      `Consumption (kWh) : ${r.kwh}`, `Consumption (kVAh) : ${r.kvah}`, `PF : ${r.pf}`, `Energy Charges Rs ${r.energyCharges}`, `Fixed Charges Rs ${r.demandCharges}`,
      `PF Penalty Rs ${r.pfPenalty}`, `Net Amount Payable Rs ${r.amount}`,
    ],
    tangedco: [
      'SAMPLE BILL - NOT AN OFFICIAL DOCUMENT', 'TANGEDCO (sample layout)', `Service Connection No: 04-123-${String(r.consumerNo).slice(-6)}`,
      `Meter No ${r.meter}`, `Billing period ${d(r.periodStart).replace(/-/g, '/')} - ${d(r.periodEnd).replace(/-/g, '/')}`, `Units Consumed (kWh) = ${r.kwh}`, `Units (kVAh) = ${r.kvah}`,
      `Power Factor ${r.pf}`, `Max Demand (kVA) ${r.maxDemandKva}`, `Energy Charges ${r.energyCharges}`, `Total Amount ${r.amount}`,
    ],
    generic: [
      'SAMPLE BILL - NOT AN OFFICIAL DOCUMENT', 'ELECTRICITY BILL (sample layout)', `Consumer Number ${r.consumerNo}`,
      `Billing Period ${r.periodStart} to ${r.periodEnd}`, `Active Energy (kWh) ${r.kwh}`, `Apparent Energy (kVAh) ${r.kvah}`, `Power Factor ${r.pf}`,
      `Max Demand (kVA) ${r.maxDemandKva}`, `Total Amount Payable ${r.amount}`,
    ],
  }[layout];
  let t = L.join('\n');
  if (noise) { // OCR-style noise: case changes, stray spaces, O for 0
    t = t.replace(/kWh/g, noise > 1 ? 'KWH' : 'kWh').replace(/kVAh/g, noise > 1 ? 'KVAH' : 'kVAh').replace(/:/g, ' :').replace(/ {1}/g, '  ');
    t = t.replace(/(\d)0(\d)/, '$1O$2');
  }
  return t;
}
export function fuelText(f) {
  return ['SAMPLE RECEIPT - NOT AN OFFICIAL DOCUMENT', f.vendor, 'Tax Invoice / Cash Memo', `Date: ${dmy(f.date)}`, `Product: High Speed Diesel (HSD) - DG set`,
    `Quantity: ${f.qty} L`, `Rate: Rs ${f.rate.toFixed(2)}`, `Total Amount: Rs ${f.amount}`].join('\n');
}

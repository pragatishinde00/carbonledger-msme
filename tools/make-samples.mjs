// Generates sample files in /samples (generic layouts, clearly marked as samples).
import { jsPDF } from 'jspdf';
import { mkdirSync, writeFileSync } from 'node:fs';
import { sampleElectricity, sampleFuel, samplePurchasesCSV, billText, fuelText } from '../js/parsers/samples.js';

const out = new URL('../samples/', import.meta.url);
mkdirSync(new URL('electricity/', out), { recursive: true }); mkdirSync(new URL('fuel/', out), { recursive: true });
const pdf = (text, title) => {
  const d = new jsPDF({ unit: 'mm', format: 'a4' });
  d.setFont('courier', 'normal'); d.setFontSize(12); d.text(title, 15, 20); d.setFontSize(11);
  d.text(text.split('\n'), 15, 32, { lineHeightFactor: 1.6 });
  return Buffer.from(d.output('arraybuffer'));
};
const layouts = ['msedcl', 'msedcl', 'msedcl', 'bescom', 'tangedco', 'generic'];
const bundle = {};
const files = [];
sampleElectricity(2025).forEach((r, i) => {
  const lay = layouts[i % layouts.length], name = `electricity/bill_${r.ym}.pdf`, buf = pdf(billText(lay, r), 'ELECTRICITY BILL - SAMPLE');
  writeFileSync(new URL(name, out), buf); bundle[name] = buf.toString('base64'); files.push(name);
});
sampleFuel(2025).forEach((f) => {
  const name = `fuel/diesel_${f.date}.pdf`, buf = pdf(fuelText(f), 'FUEL RECEIPT - SAMPLE');
  writeFileSync(new URL(name, out), buf); bundle[name] = buf.toString('base64'); files.push(name);
});
const csv = samplePurchasesCSV(2025).map((r) => r.map((c) => (/[,"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');
writeFileSync(new URL('tally_purchases_FY2025-26.csv', out), csv); bundle['tally_purchases_FY2025-26.csv'] = Buffer.from(csv).toString('base64'); files.push('tally_purchases_FY2025-26.csv');
writeFileSync(new URL('manifest.json', out), JSON.stringify({ note: 'Sample files for a fictional MSME. Not real bills.', files }, null, 1));
writeFileSync(new URL('bundle.json', out), JSON.stringify(bundle));
console.log('wrote', files.length, 'sample files + bundle.json');

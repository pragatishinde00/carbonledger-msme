// PDF generation (jsPDF + autotable) and QR. Built-in PDF fonts lack the rupee sign, so PDFs write "Rs.".
import { loadPdfLibs, loadQr } from './dom.js?v=20261220b';

const rs = (n) => 'Rs. ' + Math.round(n).toLocaleString('en-IN');
const num = (n, d = 2) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
const INK = [15, 36, 48], TEAL = [11, 127, 114], GREY = [71, 95, 107];

export const verifyUrl = (id) => new URL('../../verify.html?id=' + encodeURIComponent(id), import.meta.url).href;

async function qrDataUrl(text) {
  const qrcode = await loadQr(); const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createDataURL(6, 2);
}
function header(doc, title, sub) {
  doc.setFillColor(10, 36, 51); doc.rect(0, 0, 210, 28, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17); doc.text('CarbonLedger MSME', 14, 13);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text(title, 14, 20); if (sub) doc.text(sub, 196, 20, { align: 'right' });
  doc.setTextColor(...INK);
}
function footer(doc, text) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.text(doc.splitTextToSize(text, 150), 14, 286); doc.text(`Page ${i} of ${n}`, 196, 290, { align: 'right' }); }
}
const sect = (doc, y, title) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...TEAL); doc.text(title, 14, y); doc.setTextColor(...INK); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); return y + 5; };
const after = (doc, gap = 8) => doc.lastAutoTable.finalY + gap;

export async function passportPdf(p) {
  const { jsPDF } = await loadPdfLibs(); const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  header(doc, 'Value-Chain Carbon Disclosure (Buyer Passport)', p.period.label);
  let y = 38; doc.setFontSize(15); doc.setFont('helvetica', 'bold'); doc.text(p.company.name, 14, y); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text([`GSTIN: ${p.company.gstin || 'not provided'}   State: ${p.company.state || '-'}   Sector: ${p.company.sector || '-'}`, `Cluster: ${p.company.cluster || '-'}`, `Reporting period: ${p.period.start} to ${p.period.end} (${p.period.label})`, `Passport ID: ${p.id}   Generated: ${p.generatedAt}`], 14, y + 6);
  const q = await qrDataUrl(verifyUrl(p.id)); doc.addImage(q, 'PNG', 164, 33, 32, 32); doc.setFontSize(7); doc.text('Scan to verify', 180, 67, { align: 'center' });
  y = 74; doc.setFillColor(253, 236, 203); doc.rect(14, y - 4, 182, 15, 'F'); doc.setFontSize(8.5); doc.text(doc.splitTextToSize(p.statement, 176), 17, y + 1); y += 18;
  y = sect(doc, y, '1. Emissions summary');
  doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 9 }, head: [['Scope', 'tCO2e', 'Method']], body: [['Scope 1 (fuel)', num(p.emissions.scope1_tCO2e, 3), p.method.scope1], ['Scope 2 (electricity)', num(p.emissions.scope2_tCO2e, 3), p.method.scope2], ['Scope 3 (purchased goods)', num(p.emissions.scope3_tCO2e, 3), p.method.scope3], [{ content: 'Total', styles: { fontStyle: 'bold' } }, { content: num(p.emissions.total_tCO2e, 3), styles: { fontStyle: 'bold' } }, '']] });
  y = after(doc); y = sect(doc, y, '2. Intensity');
  doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 9 }, head: [['Measure', 'Value']], body: [['tCO2e per Rs. 1 lakh revenue', p.intensity.tCO2e_per_INR_lakh == null ? 'n/a' : num(p.intensity.tCO2e_per_INR_lakh, 3)], [`kgCO2e per ${p.intensity.output_unit || 'unit'} of output`, p.intensity.kgCO2e_per_unit_output == null ? 'n/a' : num(p.intensity.kgCO2e_per_unit_output, 3)]] });
  y = after(doc); y = sect(doc, y, '3. Data quality');
  const dq = p.dataQuality; doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 9 }, head: [['Score (0-100)', 'Completeness', 'Measured kg', 'Estimated kg', 'Spend-based kg']], body: [[dq.score, `${dq.completeness_pct}% (${dq.months_with_electricity}/12 months)`, num(dq.measured_kg, 0), num(dq.estimated_kg, 0), num(dq.spend_based_kg, 0)]] });
  y = after(doc); y = sect(doc, y, `4. Emission factors used (version ${p.factorVersion})`);
  doc.autoTable({ startY: y, theme: 'striped', headStyles: { fillColor: TEAL }, styles: { fontSize: 8 }, head: [['Factor', 'Value', 'Unit', 'Source', 'Year']], body: p.factors.map((f) => [f.key, f.value, f.unit, `${f.name}${f.url ? '\n' + f.url : ''}`, f.year]), columnStyles: { 3: { cellWidth: 90 } } });
  y = after(doc); y = sect(doc, y, '5. Source documents and SHA-256 evidence hashes');
  doc.autoTable({ startY: y, theme: 'striped', headStyles: { fillColor: TEAL }, styles: { fontSize: 7, font: 'courier' }, head: [['File', 'Type', 'SHA-256']], body: p.documents.map((d) => [d.name + (d.sample ? ' (sample)' : ''), d.kind, d.sha256]), columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 18 }, 2: { cellWidth: 'auto' } } });
  y = after(doc); if (y > 240) { doc.addPage(); y = 20; } y = sect(doc, y, '6. Edit log summary');
  doc.text(`${p.editLogSummary.totalEdits} manual corrections recorded (old value, new value, who, when). By field: ${Object.entries(p.editLogSummary.byField).map(([k, v]) => `${k} x${v}`).join(', ') || 'none'}.`, 14, y + 2); y += 10;
  y = sect(doc, y, '7. Reduction plan');
  doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 8.5 }, head: [['Action', 'Status', 'Investment', 'Saving / yr', 'tCO2e / yr']], body: p.reductionPlan.length ? p.reductionPlan.map((u) => [u.name, u.status, rs(u.capex_INR || 0), rs(u.expected_saving_INR_per_year || 0), num(u.expected_tCO2e_per_year || 0, 1)]) : [['No actions recorded yet', '', '', '', '']] });
  footer(doc, 'Self-declared, evidence-linked disclosure. Not a government certificate or third-party verification. Verify evidence at: ' + verifyUrl(p.id));
  return doc;
}

export async function bankSummaryPdf({ company, fy, fp, set, rd, ctx }) {
  const { jsPDF } = await loadPdfLibs(); const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  header(doc, 'Green Upgrade & Loan Readiness Summary', `FY ${fy}-${String(fy + 1).slice(2)}`);
  let y = 38; doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(company.name, 14, y); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
  doc.text(`GSTIN: ${company.gstin || '-'}   State: ${company.state || '-'}   Sector: ${company.sector || '-'}`, 14, y + 6);
  doc.setFillColor(253, 236, 203); doc.rect(14, y + 10, 182, 12, 'F'); doc.setFontSize(8.5); doc.text(doc.splitTextToSize('INDICATIVE SELF-ASSESSMENT. This is not a credit rating, not a lending decision and has not been reviewed by any bank or NBFC.', 176), 17, y + 15); y += 30;
  y = sect(doc, y, `Readiness score: ${rd.score}/100 (${rd.band})`);
  doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 9 }, head: [['Component', 'Points', 'Max']], body: [['Data completeness', Math.round(rd.parts.completeness), 30], ['Months of history', Math.round(rd.parts.history), 20], ['Verified-document share', Math.round(rd.parts.verified), 20], ['Projected savings', Math.round(rd.parts.savings), 15], ['Payback quality', Math.round(rd.parts.payback), 15]] });
  y = after(doc); y = sect(doc, y, 'Business baseline');
  doc.autoTable({ startY: y, theme: 'grid', headStyles: { fillColor: TEAL }, styles: { fontSize: 9 }, head: [['Item', 'Value']], body: [['Annual electricity cost', rs(ctx.annualCost)], ['Annual electricity use', num(ctx.annualKwh, 0) + ' kWh'], ['Total emissions', num(fp.totalKg / 1000, 2) + ' tCO2e'], ['Data completeness', fp.completeness + '%']] });
  y = after(doc); y = sect(doc, y, 'Proposed upgrade plan (combined, no double counting)');
  doc.autoTable({ startY: y, theme: 'striped', headStyles: { fillColor: TEAL }, styles: { fontSize: 8.5 }, head: [['Upgrade', 'Investment', 'Saving / yr', 'tCO2e / yr', 'Payback (months)']], body: [...set.results.map((r) => [r.name, rs(r.capex), rs(r.saveInr), num(r.saveT, 1), Number.isFinite(r.paybackMonths) ? Math.round(r.paybackMonths) : '-']), [{ content: 'Total', styles: { fontStyle: 'bold' } }, rs(set.capex), rs(set.saveInr), num(set.saveT, 1), Number.isFinite(set.paybackMonths) ? Math.round(set.paybackMonths) : '-']] });
  y = after(doc); doc.setFontSize(8); doc.text(doc.splitTextToSize('Savings are estimates from the factory\'s own bills and editable planning assumptions (see METHODOLOGY). Quotes from vendors should replace these assumptions before any loan application.', 180), 14, y);
  footer(doc, 'Generated by CarbonLedger MSME. Indicative only.');
  return doc;
}

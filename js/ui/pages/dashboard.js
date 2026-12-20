import { repo, S, footprintFor, canEdit } from '../service.js?v=20261220b';
import { $, $$, esc, emptyState, fmtT, fmtN, loadChart, cssVar, monthLabel, toast } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { rupees } from '../../core/units.js?v=20261220b';
import { percentileOf, betterThan, sizeBand } from '../../core/benchmark.js?v=20261220b';

let charts = [];
const onTheme = () => { if (window.__dashRedraw) window.__dashRedraw(); };
window.addEventListener('themechange', onTheme);

export async function render(root, { rerender }) {
  charts.forEach((c) => c.destroy()); charts = [];
  let factorId = sessionStorage.getItem('cl_fid') || S.factors.defaultId;
  const { fp, data, factorSet } = await footprintFor(S.company, S.fy, factorId);
  if (!data.electricity.length && !data.fuel.length && !data.purchases.length) { root.innerHTML = emptyState(t('dash.empty', 'Nothing to show yet'), t('dash.empty.d', 'Upload your electricity bills, fuel receipts or Tally CSV to see your emissions.'), `<a class="btn primary" href="#/upload">${t('tile.upload', 'Upload bills')}</a>`); return; }
  await repo.results.save(S.company.id, S.fy, { factorVersion: fp.factorVersion, scope1Kg: fp.scope1Kg, scope2Kg: fp.scope2Kg, scope3Kg: fp.scope3Kg, totalKg: fp.totalKg, completeness: fp.completeness, dataQualityScore: fp.dataQuality.score, monthly: fp.monthly });
  const inFy = (r) => fp.months.includes((r.periodStart || '').slice(0, 7));
  const pfPaid = data.electricity.filter(inFy).reduce((a, r) => a + (+r.pfPenalty || 0), 0), cost = data.electricity.filter(inFy).reduce((a, r) => a + (+r.amount || 0), 0);
  const flags = fp.flags.reduce((m, f) => ((m[f.type] = (m[f.type] || 0) + 1), m), {});
  const benches = await repo.benchmarks.list(); const bench = benches.find((b) => !b.contribution && b.cluster === S.company.cluster) || benches.find((b) => !b.contribution && b.sector === S.company.sector) || benches.find((b) => b.sector === 'other');
  const pct = bench && fp.intensityPerLakh != null ? percentileOf(fp.intensityPerLakh, bench) : null;
  const kpi = (label, value, unit = '', drill = '') => `<div class="kpi"><span class="label">${label}</span>${drill ? `<button class="value" data-drill="${drill}" aria-label="${esc(label)}: ${value}. ${t('dash.show', 'Show how this is calculated')}">${value}</button>` : `<span class="value">${value}</span>`}<span class="unit">${unit}</span></div>`;
  root.innerHTML = `<div class="stack">
  <div class="row between"><span class="badge info">${t('dash.factor', 'Factor set')}: ${esc(factorSet.label)}</span><div class="row"><label class="small" for="fsel">${t('dash.recalc', 'Recalculate with')}</label><select id="fsel" style="width:auto">${S.factors.list.map((f) => `<option value="${esc(f.id)}" ${f.id === factorSet.id ? 'selected' : ''}>${esc(f.id)}</option>`).join('')}</select></div></div>
  ${fp.flags.some((f) => f.type === 'only_kvah') ? `<div class="alert bad">${t('flag.onlykvah.s', 'Some bills have only kVAh and are excluded from carbon until kWh is added.')} <a href="#/records">${t('nav.records', 'Records')}</a></div>` : ''}
  ${flags.missing_months ? `<div class="alert warn">${t('dash.missing', 'Months without an electricity bill are shown as gaps, not filled in:')} ${esc(fp.flags.find((f) => f.type === 'missing_months').months.map(monthLabel).join(', '))}</div>` : ''}
  <section class="card" aria-label="KPIs"><div class="grid">
    ${kpi(t('kpi.total', 'Total emissions'), fmtT(fp.totalKg), 'tCO₂e', 'all')}${kpi(t('kpi.s1', 'Scope 1 · fuel'), fmtT(fp.scope1Kg), 'tCO₂e', 's1')}${kpi(t('kpi.s2', 'Scope 2 · electricity'), fmtT(fp.scope2Kg), 'tCO₂e', 's2')}${kpi(t('kpi.s3', 'Scope 3 · purchases'), fmtT(fp.scope3Kg), 'tCO₂e', 's3')}
    ${kpi(t('kpi.perlakh', 'Per ₹1 lakh revenue'), fp.intensityPerLakh != null ? fmtN(fp.intensityPerLakh, 3) : '—', 'tCO₂e / ₹ lakh')}${kpi(t('kpi.perunit', 'Per unit of output'), fp.intensityPerUnit != null ? fmtN(fp.intensityPerUnit, 2) : '—', `kgCO₂e / ${esc(S.company.outputUnit || 'unit')}`)}
    ${kpi(t('kpi.cost', 'Electricity bills'), rupees(cost))}${kpi(t('kpi.pf', 'PF penalty paid'), rupees(pfPaid))}${kpi(t('kpi.complete', 'Data completeness'), fp.completeness + '%', `${fp.monthsWithElectricity}/12 ${t('dash.months', 'months')}`)}${kpi(t('kpi.dq', 'Data quality score'), fp.dataQuality.score + '/100', t('dash.dq.d', 'measured > estimated > spend-based'))}</div></section>
  <div class="grid wide">
    <section class="card"><h2>${t('ch.monthly', 'Monthly emissions by scope')}</h2><div class="chart-box"><canvas id="c1" role="img" aria-label="${t('ch.monthly', 'Monthly emissions by scope')}"></canvas></div></section>
    <section class="card"><h2>${t('ch.source', 'Where emissions come from')}</h2><div class="chart-box"><canvas id="c2" role="img" aria-label="${t('ch.source', 'Where emissions come from')}"></canvas></div></section>
    <section class="card"><h2>${t('ch.mat', 'Top materials (Scope 3)')}</h2><div class="chart-box"><canvas id="c3" role="img" aria-label="${t('ch.mat', 'Top materials')}"></canvas></div></section>
    <section class="card"><h2>${t('ch.pf', 'kWh vs kVAh and power factor')}</h2><div class="chart-box"><canvas id="c4" role="img" aria-label="${t('ch.pf', 'kWh vs kVAh and power factor')}"></canvas></div></section>
    <section class="card"><h2>${t('ch.dg', 'Diesel generator vs grid electricity')}</h2><div class="chart-box"><canvas id="c5" role="img" aria-label="${t('ch.dg', 'DG vs grid')}"></canvas></div></section>
    <section class="card"><h2>${t('ch.int', 'Intensity trend (kgCO₂e per ₹1 lakh revenue)')}</h2><div class="chart-box"><canvas id="c6" role="img" aria-label="${t('ch.int', 'Intensity trend')}"></canvas></div></section></div>
  <section class="card"><h2>${t('bench.title', 'Peer benchmark')} <span class="badge warn">${t('bench.illus', 'illustrative')}</span></h2>${bench && pct != null ? `<p>${t('bench.text', 'Your intensity is {v} tCO₂e per ₹1 lakh. Compared with {c}, you are better than about {b}% of peers.', { v: fmtN(fp.intensityPerLakh, 2), c: esc(bench.cluster), b: betterThan(pct) })}</p><div class="meter" role="img" aria-label="${betterThan(pct)}%"><i style="width:${betterThan(pct)}%"></i></div><p class="hint">${t('bench.note', 'Benchmark values are illustrative until real peer data is contributed. Admin can edit them.')}</p>
  <label class="check"><input type="checkbox" id="contrib"> ${t('bench.contrib', 'Anonymously contribute my sector, cluster, size band and intensity')}</label>` : `<p class="muted">${t('bench.none', 'Add revenue in Company Settings to compare with peers.')}</p>`}</section></div>`;

  const dlg = (title, rows) => {
    const d = document.createElement('dialog'); d.style.width = 'min(60rem, calc(100vw - 2rem))';
    d.innerHTML = `<h2>${esc(title)}</h2><p class="muted small">${t('dash.math', 'Show your math: every number traces to a record, source file, factor and formula.')}</p><div class="table-wrap"><table class="cards"><thead><tr><th>${t('col.month', 'Month')}</th><th>${t('col.source', 'Source')}</th><th>${t('col.doc', 'Document')}</th><th>SHA-256</th><th>${t('col.factor', 'Factor')}</th><th>${t('col.formula', 'Formula')}</th><th class="r">kgCO₂e</th></tr></thead><tbody>${rows.map((r) => `<tr><td data-label="Month">${esc(r.ym)}</td><td data-label="Source"><div class="cell-val"><span>${esc(r.source)}</span>${r.quality !== 'measured' ? `<span class="badge warn">${esc(r.quality)}</span>` : ''}</div></td><td data-label="Document">${esc(r.docName || '—')}</td><td data-label="SHA-256" class="hash">${esc((r.hash || '').slice(0, 16))}${r.hash ? '…' : ''}</td><td data-label="Factor">${esc(r.factorKey)} = ${r.factor}</td><td data-label="Formula">${esc(r.formula)}</td><td class="r" data-label="kg">${fmtN(r.kg, 1)}</td></tr>`).join('')}</tbody></table></div><div class="btn-row" style="margin-top:1rem"><button class="btn primary" id="cl">${t('common.close', 'Close')}</button></div>`;
    d.querySelector('#cl').onclick = () => d.close(); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
  };
  $$('[data-drill]', root).forEach((b) => (b.onclick = () => { const k = b.dataset.drill; const rows = fp.items.filter((i) => k === 'all' || i.scope === +k.slice(1)); dlg(`${b.getAttribute('aria-label').split(':')[0]} — ${rows.length} ${t('dash.items', 'line items')}`, rows.sort((a, b2) => b2.kg - a.kg)); }));
  $('#fsel', root).onchange = (e) => { sessionStorage.setItem('cl_fid', e.target.value); rerender(); };
  const cb = $('#contrib', root); if (cb) cb.onchange = async () => { if (cb.checked) { await repo.benchmarks.save({ contribution: true, sector: S.company.sector, cluster: S.company.cluster, sizeBand: sizeBand(S.company.revenue), intensity: fp.intensityPerLakh, fy: S.fy }); toast(t('bench.thanks', 'Thank you — contributed anonymously.')); } };

  const Chart = await loadChart();
  const draw = () => {
    charts.forEach((c) => c.destroy()); charts = [];
    const col = { s1: cssVar('--scope1'), s2: cssVar('--scope2'), s3: cssVar('--scope3'), text: cssVar('--text'), muted: cssVar('--muted'), grid: cssVar('--chart-grid'), brand: cssVar('--brand') };
    Chart.defaults.color = col.muted; Chart.defaults.font.family = cssVar('--font'); Chart.defaults.borderColor = col.grid;
    const labels = fp.months.map(monthLabel), M = fp.monthly, opt = (extra = {}) => ({ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } }, ...extra });
    const mk = (id, cfg) => charts.push(new Chart($('#' + id, root), cfg));
    mk('c1', { type: 'bar', data: { labels, datasets: [{ label: 'Scope 1', data: M.map((m) => m.s1 / 1000), backgroundColor: col.s1 }, { label: 'Scope 2', data: M.map((m) => m.s2 / 1000), backgroundColor: col.s2 }, { label: 'Scope 3', data: M.map((m) => m.s3 / 1000), backgroundColor: col.s3 }] }, options: opt({ scales: { x: { stacked: true }, y: { stacked: true, title: { display: true, text: 'tCO₂e' } } } }) });
    const src = Object.entries(fp.bySource).sort((a, b) => b[1] - a[1]); const palette = [col.s2, col.s1, col.s3, ...[4, 5, 6, 7, 8, 9].map((i) => cssVar('--chart-' + i))];
    mk('c2', { type: 'doughnut', data: { labels: src.map((s) => s[0].replace(/^purchased\s+/i, '')), datasets: [{ data: src.map((s) => s[1] / 1000), backgroundColor: src.map((_, i) => palette[i % palette.length]), borderColor: cssVar('--surface') }] }, options: opt() });
    const mat = Object.entries(fp.byMaterial).sort((a, b) => b[1] - a[1]).slice(0, 8);
    mk('c3', { type: 'bar', data: { labels: mat.map((m) => m[0]), datasets: [{ label: 'tCO₂e', data: mat.map((m) => m[1] / 1000), backgroundColor: col.s3 }] }, options: opt({ indexAxis: 'y', plugins: { legend: { display: false } } }) });
    mk('c4', { data: { labels, datasets: [{ type: 'bar', label: 'kWh', data: M.map((m) => Math.round(m.kwh)), backgroundColor: col.s2, yAxisID: 'y' }, { type: 'bar', label: 'kVAh', data: M.map((m) => Math.round(m.kvah)), backgroundColor: col.s3, yAxisID: 'y' }, { type: 'line', label: 'PF', data: fp.months.map((mm) => { const r = data.electricity.filter((e) => (e.periodStart || '').slice(0, 7) === mm); return r.length ? r.reduce((a, e) => a + (+e.pf || 0), 0) / r.length || null : null; }), borderColor: col.s1, backgroundColor: col.s1, yAxisID: 'y1', spanGaps: true }] }, options: opt({ scales: { y: { title: { display: true, text: 'units' } }, y1: { position: 'right', min: 0.8, max: 1, grid: { drawOnChartArea: false }, title: { display: true, text: 'PF' } } } }) });
    const dgU = fp.months.map((mm) => { const e = data.electricity.filter((r) => (r.periodStart || '').slice(0, 7) === mm).reduce((a, r) => a + (+r.dgUnits || 0), 0); const f = data.fuel.filter((r) => r.fuelType === 'diesel' && r.usage === 'dg' && (r.date || '').slice(0, 7) === mm).reduce((a, r) => a + (+r.qty || 0) * 3, 0); return Math.round(e || f); });
    mk('c5', { type: 'bar', data: { labels, datasets: [{ label: 'Grid kWh', data: M.map((m) => Math.round(m.kwh)), backgroundColor: col.s2 }, { label: 'DG kWh', data: dgU, backgroundColor: col.s3 }] }, options: opt({ scales: { x: { stacked: true }, y: { stacked: true } } }) });
    const revM = (S.company.revenue || 0) / 12 / 1e5;
    mk('c6', { type: 'line', data: { labels, datasets: [{ label: 'kgCO₂e / ₹ lakh', data: M.map((m) => (revM > 0 && m.s1 + m.s2 + m.s3 > 0 ? (m.s1 + m.s2 + m.s3) / revM : null)), borderColor: col.brand, backgroundColor: col.brand, spanGaps: true, tension: 0.25 }] }, options: opt({ plugins: { legend: { display: false } } }) });
  };
  window.__dashRedraw = () => { if ($('#c1')) draw(); };
  draw();
}

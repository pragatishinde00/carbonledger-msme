import { repo, S, footprintFor, upgradeContext, rankAll, evaluateSet, readiness, canEdit } from '../service.js?v=20261220b';
import { $, $$, esc, emptyState, fmtN, fmtT, loadChart, cssVar, toast, download, withBtnLoad } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { rupees } from '../../core/units.js?v=20261220b';
import { ORDER, projectEmissions } from '../../core/upgrades.js?v=20261220b';
import { solarSizeKw } from '../../core/detectors.js?v=20261220b';

let charts = [];
const wrap = (s, n) => s.split(' ').reduce((l, w) => { const last = l[l.length - 1]; if (last !== undefined && (last + ' ' + w).length <= n) l[l.length - 1] = last + ' ' + w; else l.push(w); return l; }, []);
export async function render(root) {
  charts.forEach((c) => c.destroy()); charts = [];
  const { fp, data } = await footprintFor();
  if (!data.electricity.length) { root.innerHTML = emptyState(t('sim.empty', 'We need your electricity bills first'), t('sim.empty.d', 'Upload your electricity bills and the simulator will find your best savings.'), `<a class="btn primary" href="#/upload">${t('tile.upload', 'Upload bills')}</a>`); return; }
  const base = upgradeContext(fp, data), A = S.assumptions;
  const maxSolar = Math.round(solarSizeKw(base.annualKwh, base.yieldKw, Infinity, 1.0));
  const st = { sel: new Set(rankAll(base, A).filter((r) => r.paybackMonths < 60).map((r) => r.id)), solarKw: Math.round(solarSizeKw(base.annualKwh, base.yieldKw)), tariff: +base.tariff.toFixed(2), diesel: Math.round(base.dieselPrice), rate: +(A.global.discountRate * 100).toFixed(1) };
  const ctxNow = () => upgradeContext(fp, data, S.company, { tariff: st.tariff, dieselPrice: st.diesel, discountRate: st.rate / 100, solarKw: st.solarKw });
  const det = base;
  root.innerHTML = `<div class="stack">
  <section class="card"><h2>${t('sim.found', 'What we found in your bills')}</h2><div class="grid">
    <div class="alert ${det.lowPf.found ? 'warn' : 'ok'}"><strong>${t('det.pf', 'Power factor')}</strong><br>${det.lowPf.found ? t('det.pf.bad', 'Low in {n} months (avg {pf}). Penalty ≈ {p} a year. Needs about {k} kVAR of capacitors.', { n: det.lowPf.months, pf: det.lowPf.avgPf.toFixed(2), p: rupees(det.lowPf.penaltyPerYear), k: Math.ceil(det.lowPf.kvar) }) : t('det.ok', 'Looks fine.')}</div>
    <div class="alert ${det.dg.found ? 'warn' : 'ok'}"><strong>${t('det.dg', 'Diesel generator')}</strong><br>${det.dg.found ? t('det.dg.bad', 'DG power costs ₹{d}/kWh vs grid ₹{g}/kWh.', { d: det.dg.dgCostPerKwh.toFixed(1), g: det.dg.gridRate.toFixed(1) }) : t('det.ok', 'Looks fine.')}</div>
    <div class="alert ${det.peak.found ? 'warn' : 'ok'}"><strong>${t('det.tod', 'Peak-hour use')}</strong><br>${det.peak.found ? t('det.tod.bad', '{p}% of units are in peak hours.', { p: Math.round(det.peak.share * 100) }) : t('det.ok', 'Looks fine.')}</div>
    <div class="alert info"><strong>${t('det.solar', 'Solar potential')}</strong><br>${t('det.solar.d', 'Roughly {k} kW fits your usage in {s}.', { k: Math.round(solarSizeKw(base.annualKwh, base.yieldKw)), s: esc(base.state) })}</div></div></section>
  <section class="card" aria-labelledby="wi"><h2 id="wi">${t('sim.whatif', 'What-if simulator')}</h2><div class="form-grid">
    <div class="field"><label for="sl-solar">${t('sim.solar', 'Solar size')}: <output id="o-solar">${st.solarKw}</output> kW</label><input id="sl-solar" type="range" min="0" max="${Math.max(maxSolar, 10)}" step="1" value="${st.solarKw}"></div>
    <div class="field"><label for="sl-tariff">${t('sim.tariff', 'Grid tariff')}: ₹<output id="o-tariff">${st.tariff}</output>/kWh</label><input id="sl-tariff" type="range" min="4" max="16" step="0.1" value="${st.tariff}"></div>
    <div class="field"><label for="sl-diesel">${t('sim.diesel', 'Diesel price')}: ₹<output id="o-diesel">${st.diesel}</output>/L</label><input id="sl-diesel" type="range" min="70" max="130" step="1" value="${st.diesel}"></div>
    <div class="field"><label for="sl-rate">${t('sim.discount', 'Discount rate (%)')}: <output id="o-rate">${st.rate}</output>%</label><input id="sl-rate" type="range" min="6" max="20" step="0.5" value="${st.rate}"></div></div>
  <div class="grid" style="margin-top:1rem" id="sum" aria-live="polite"></div></section>
  <section class="card"><h2>${t('sim.rank', 'Ranked upgrades')}</h2><p class="muted small">${t('sim.rank.d', 'Each row is evaluated alone. Tick the ones you want in your plan — combined savings are corrected so nothing is counted twice.')}</p><div class="table-wrap" id="tbl"></div>
  <div class="btn-row" style="margin-top:1rem">${canEdit() ? `<button class="btn primary" id="add">${t('sim.add', 'Add ticked upgrades to my checklist')}</button>` : ''}</div></section>
  <div class="grid wide"><section class="card"><h2>${t('sim.proj', 'Projected emissions')}</h2><div class="chart-box"><canvas id="pc" role="img" aria-label="${t('sim.proj', 'Projected emissions')}"></canvas></div></section>
  <section class="card"><h2>${t('sim.mac', 'Marginal abatement cost (₹ per tCO₂e)')}</h2><div class="chart-box"><canvas id="mc" role="img" aria-label="${t('sim.mac', 'Marginal abatement cost')}"></canvas></div><p class="hint">${t('sim.mac.d', 'Below zero = saves money while cutting carbon.')}</p></section></div>
  <section class="card" id="loan"></section></div>`;

  const update = async () => {
    const ctx = ctxNow(), ranked = rankAll(ctx, A), set = evaluateSet([...st.sel], ctx, A);
    $('#sum', root).innerHTML = [[t('sim.capex', 'Investment'), rupees(set.capex)], [t('sim.save', 'Saved per year'), rupees(set.saveInr)], [t('sim.payback', 'Payback'), Number.isFinite(set.paybackMonths) ? `${fmtN(set.paybackMonths, 0)} ${t('sim.months', 'months')}` : '—'], [t('sim.co2', 'CO₂ cut per year'), `${fmtT(set.saveKg)} t`], [t('sim.npv', 'NPV'), rupees(set.npv)], [t('sim.pct', 'Cut vs today'), fp.totalKg ? `${Math.round((set.saveKg / fp.totalKg) * 100)}%` : '—']].map(([l, v]) => `<div class="kpi"><span class="label">${l}</span><span class="value">${v}</span></div>`).join('');
    const rows = ranked.map((r) => `<tr><td data-label=""><label class="check"><input type="checkbox" data-u="${r.id}" ${st.sel.has(r.id) ? 'checked' : ''} aria-label="${esc(r.name)}"> <span>${esc(t('up.' + r.id, r.name))}</span></label></td><td class="r" data-label="${t('sim.capex', 'Investment')}">${rupees(r.capex)}</td><td class="r" data-label="${t('sim.save', 'Saved / yr')}">${rupees(r.saveInr)}</td><td class="r" data-label="tCO₂e/yr">${fmtN(r.saveT, 1)}</td><td class="r" data-label="${t('sim.payback', 'Payback')}">${Number.isFinite(r.paybackMonths) && r.capex > 0 ? fmtN(r.paybackMonths, 0) + ' m' : '—'}</td><td class="r" data-label="NPV">${rupees(r.npv)}</td><td class="r" data-label="IRR">${r.irr != null ? fmtN(r.irr * 100, 0) + '%' : '—'}</td><td class="r" data-label="₹/tCO₂e">${r.macPerT != null ? fmtN(r.macPerT, 0) : '—'}</td><td data-label="${t('sim.conf', 'Confidence')}"><span class="badge ${r.confidence === 'high' ? 'ok' : r.confidence === 'low' ? 'warn' : 'info'}" title="${esc(r.source)}">${esc(r.confidence)}</span></td></tr>`).join('');
    $('#tbl', root).innerHTML = `<table class="cards"><thead><tr><th>${t('sim.upgrade', 'Upgrade')}</th><th class="r">${t('sim.capex', 'Investment')}</th><th class="r">${t('sim.save', 'Saved / yr')}</th><th class="r">tCO₂e/yr</th><th class="r">${t('sim.payback', 'Payback')}</th><th class="r">NPV</th><th class="r">IRR</th><th class="r">₹/tCO₂e</th><th>${t('sim.conf', 'Confidence')}</th></tr></thead><tbody>${rows}</tbody></table>`;
    $$('[data-u]', root).forEach((c) => (c.onchange = () => { c.checked ? st.sel.add(c.dataset.u) : st.sel.delete(c.dataset.u); update(); }));
    const Chart = await loadChart(); charts.forEach((c) => c.destroy()); charts = [];
    Chart.defaults.color = cssVar('--muted'); Chart.defaults.font.family = cssVar('--font'); Chart.defaults.borderColor = cssVar('--chart-grid');
    const proj = projectEmissions(fp.totalKg / 1000, set.saveKg / 1000, 10);
    charts.push(new Chart($('#pc', root), { type: 'line', data: { labels: proj.map((p) => `Y${p.year}`), datasets: [{ label: t('sim.base', 'Today’s pace'), data: proj.map((p) => p.baseline), borderColor: cssVar('--scope3'), backgroundColor: cssVar('--scope3') }, { label: t('sim.after', 'With my plan'), data: proj.map((p) => p.reduced), borderColor: cssVar('--brand'), backgroundColor: cssVar('--brand'), fill: false }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { title: { display: true, text: 'tCO₂e / year' }, beginAtZero: true } } } }));
    const mac = ranked.filter((r) => r.macPerT != null).sort((a, b) => a.macPerT - b.macPerT);
    charts.push(new Chart($('#mc', root), { type: 'bar', data: { labels: mac.map((r) => wrap(t('up.' + r.id, r.name), 24)), datasets: [{ label: '₹/tCO₂e', data: mac.map((r) => Math.round(r.macPerT)), backgroundColor: mac.map((r) => (r.macPerT < 0 ? cssVar('--ok') : cssVar('--warn'))) }] }, options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { afterLabel: (c) => `${fmtN(mac[c.dataIndex].saveT, 1)} tCO₂e/yr` } } } } }));
    const best = [...ranked].sort((a, b) => a.paybackMonths - b.paybackMonths)[0];
    const rd = readiness(fp, data, ctx, set.results.length ? { saveInr: set.saveInr, paybackMonths: set.paybackMonths } : best);
    $('#loan', root).innerHTML = `<div class="row between"><div><h2>${t('loan.title', 'Green-Loan Readiness Score')}</h2><p class="muted small" style="max-width:46rem">${t('loan.disc', 'An indicative self-assessment to prepare for conversations with SIDBI or an NBFC. It is not a credit rating and not a lending decision.')}</p></div><div class="score-ring" style="--p:${rd.score}" role="img" aria-label="${rd.score} / 100"><span>${rd.score}</span></div></div>
    <div class="grid">${[['completeness', t('loan.c', 'Data completeness'), 30], ['history', t('loan.h', 'Months of history'), 20], ['verified', t('loan.v', 'Verified documents'), 20], ['savings', t('loan.s', 'Projected savings'), 15], ['payback', t('loan.p', 'Payback quality'), 15]].map(([k, l, max]) => `<div><div class="small">${l}: <strong>${Math.round(rd.parts[k])}/${max}</strong></div><div class="meter"><i style="width:${(rd.parts[k] / max) * 100}%"></i></div></div>`).join('')}</div>
    <div class="btn-row" style="margin-top:1rem"><span class="badge ${rd.score >= 75 ? 'ok' : rd.score >= 50 ? 'info' : 'warn'}">${esc(rd.band)}</span><button class="btn" id="bank">${t('loan.pdf', 'Download bank summary (PDF)')}</button></div>`;
    $('#bank', root).onclick = (e) => withBtnLoad(e.currentTarget, t('common.generating', 'Generating PDF…'), async () => { const { bankSummaryPdf } = await import('../pdf.js?v=20261220b'); const doc = await bankSummaryPdf({ company: S.company, fy: S.fy, fp, set, rd, ctx }); download(`bank-summary-FY${S.fy}.pdf`, doc.output('blob')); });
    window.__sim = { set, ranked, st, rd };
  };
  const bind = (id, key, fmt = Number, out) => { const el = $('#sl-' + id, root); el.oninput = () => { st[key] = fmt(el.value); $('#o-' + id, root).textContent = el.value; update(); }; };
  bind('solar', 'solarKw'); bind('tariff', 'tariff'); bind('diesel', 'diesel'); bind('rate', 'rate');
  $('#add', root)?.addEventListener('click', (e) => withBtnLoad(e.currentTarget, t('common.saving', 'Saving…'), async () => {
    const ctx = ctxNow(), existing = await repo.upgrades.list(S.company.id); let n = 0;
    for (const r of evaluateSet([...st.sel], ctx, A).results) { if (existing.some((u) => u.upgradeId === r.id)) continue; await repo.upgrades.save(S.company.id, { upgradeId: r.id, name: r.name, status: 'planned', capex: Math.round(r.capex), expectedSaveInr: Math.round(r.saveInr), expectedSaveT: +r.saveT.toFixed(2), actualSaveInr: null }); n++; }
    toast(t('sim.added', '{n} upgrades added to your checklist', { n }));
  }));
  await update();
}

import { esc, icon, emptyState, fmtT, fmtN } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { footprintFor } from '../service.js?v=20261220b';
import { rupees } from '../../core/units.js?v=20261220b';

export async function render(root, { S }) {
  const { fp, data } = await footprintFor();
  const hasData = data.electricity.length + data.fuel.length + data.purchases.length > 0;
  const todos = [];
  if (!hasData) todos.push(['upload', t('todo.start', 'Upload your first electricity bill, fuel receipt or Tally CSV'), '#/upload']);
  else {
    const miss = fp.flags.find((f) => f.type === 'missing_months'); if (miss) todos.push(['warn', t('todo.missing', '{n} months have no electricity bill yet', { n: miss.months.length }), '#/upload']);
    if (fp.flags.some((f) => f.type === 'low_pf')) todos.push(['warn', t('todo.pf', 'Low power factor found — see how much it costs you'), '#/simulator']);
    if (fp.flags.some((f) => f.type === 'needs_category')) todos.push(['warn', t('todo.cat', 'Some purchases need a material category'), '#/records']);
    if (fp.flags.some((f) => f.type === 'only_kvah')) todos.push(['warn', t('todo.kvah', 'A bill shows only kVAh — add the kWh reading'), '#/records']);
    todos.push(['ok', t('todo.passport', 'Create a Buyer Passport for your customer'), '#/passport']);
  }
  root.innerHTML = `<div class="stack">
  <div class="grid">
    <a class="tile" href="#/upload"><span class="ico">${icon('upload')}</span><h3>${t('tile.upload', 'Upload bills')}</h3><span class="muted small">${t('tile.upload.d', 'Drop electricity bills, fuel receipts or a Tally CSV')}</span></a>
    <a class="tile" href="#/dashboard"><span class="ico">${icon('chart')}</span><h3>${t('tile.dash', 'See my emissions')}</h3><span class="muted small">${hasData ? `${fmtT(fp.totalKg)} tCO₂e · ${t('common.thisfy', 'this year')}` : t('tile.dash.d', 'Scope 1, 2 and 3 in one place')}</span></a>
    <a class="tile" href="#/simulator"><span class="ico">${icon('bolt')}</span><h3>${t('tile.sim', 'Savings simulator')}</h3><span class="muted small">${t('tile.sim.d', 'Find upgrades with the best payback')}</span></a>
    <a class="tile" href="#/passport"><span class="ico">${icon('passport')}</span><h3>${t('tile.pass', 'Buyer Passport')}</h3><span class="muted small">${t('tile.pass.d', 'One-click disclosure your buyer can verify')}</span></a>
  </div>
  <div class="grid two">
    <section class="card" aria-labelledby="td"><h2 id="td">${t('home.todo', 'What to do next')}</h2>
      <ul style="list-style:none;padding:0;margin:0;display:grid;gap:.6rem">${todos.map(([k, txt, href]) => `<li><a class="row" href="${href}" style="text-decoration:none"><span class="badge ${k === 'warn' ? 'warn' : k === 'ok' ? 'ok' : 'info'}">${k === 'warn' ? '!' : '→'}</span><span>${esc(txt)}</span></a></li>`).join('')}</ul></section>
    <section class="card" aria-labelledby="sn"><h2 id="sn">${t('home.snapshot', 'Snapshot')}</h2>${hasData ? `<div class="grid kpi-row">
      <div class="kpi"><span class="label">${t('kpi.total', 'Total emissions')}</span><span class="value">${fmtT(fp.totalKg)}</span><span class="unit">tCO₂e</span></div>
      <div class="kpi"><span class="label">${t('kpi.cost', 'Electricity bills')}</span><span class="value">${rupees(data.electricity.reduce((a, r) => a + (+r.amount || 0), 0))}</span></div>
      <div class="kpi"><span class="label">${t('kpi.complete', 'Data completeness')}</span><span class="value">${fp.completeness}%</span></div></div>` : emptyState(t('empty.nodata', 'No data yet'), t('empty.nodata.d', 'Upload your bills and receipts to see your emissions and savings.'), `<a class="btn primary" href="#/upload">${t('tile.upload', 'Upload bills')}</a>`)}</section>
  </div>
  <div class="privacy">${icon('shield', 20)}<span>${t('privacy.long', 'Privacy promise: your bills, receipts and CSVs are read inside your own browser. They are never uploaded. Only extracted numbers and file fingerprints (SHA-256) are stored.')}</span></div></div>`;
}

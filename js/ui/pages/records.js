import { repo, S, loadData, canEdit } from '../service.js?v=20261220b';
import { $, $$, esc, toast, confirmDialog, emptyState, fmtN, formDialog } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { fieldsForm, readForm, validate } from '../fields.js?v=20261220b';
import { fyOfDate } from '../../core/units.js?v=20261220b';
import { inr } from '../../core/units.js?v=20261220b';

const COLS = {
  electricity: [['periodStart', 'Period', (r) => `${r.periodStart} → ${r.periodEnd}`], ['meter', 'Meter'], ['kwh', 'kWh', null, 1], ['kvah', 'kVAh', null, 1], ['pf', 'PF', (r) => r.pf ?? ''], ['amount', '₹ Bill', (r) => (r.amount != null ? inr(r.amount) : ''), 1]],
  fuel: [['date', 'Date'], ['fuelType', 'Fuel'], ['qty', 'Qty', (r) => `${r.qty} ${r.unit}`, 1], ['vendor', 'Vendor'], ['amount', '₹ Amount', (r) => (r.amount != null ? inr(r.amount) : ''), 1]],
  purchase: [['date', 'Date'], ['party', 'Supplier'], ['item', 'Item'], ['hsn', 'HSN'], ['qty', 'Qty', (r) => (r.qty != null ? `${r.qty} ${r.unit || ''}` : ''), 1], ['value', '₹ Value', (r) => (r.value != null ? inr(r.value) : ''), 1], ['category', 'Category']],
};
export async function render(root, { rerender }) {
  let kind = localStorage.getItem('cl_rec_tab') || 'electricity', q = '', allYears = false;
  const data = await loadData(), edit = canEdit(), log = await repo.editLog.list(S.company.id);
  const draw = () => {
    let list = ({ electricity: data.electricity, fuel: data.fuel, purchase: data.purchases }[kind] || []).slice();
    const fyOf = (r) => (kind === 'electricity' ? fyOfDate(r.periodStart) : fyOfDate(r.date));
    if (!allYears) list = list.filter((r) => fyOf(r) === S.fy);
    if (q) list = list.filter((r) => JSON.stringify(Object.values(r)).toLowerCase().includes(q.toLowerCase()));
    list.sort((a, b) => String(b.periodStart || b.date).localeCompare(String(a.periodStart || a.date)));
    const cols = COLS[kind];
    const docName = (r) => { const d = data.documents.find((x) => x.id === r.docId); return d ? d.name : r.manual ? t('rec.manual', 'manual entry') : ''; };
    root.innerHTML = `<div class="stack"><div class="tabs" role="tablist">${['electricity', 'fuel', 'purchase', 'log'].map((k) => `<button class="btn ${k === kind ? 'primary' : ''}" role="tab" aria-selected="${k === kind}" data-tab="${k}">${t('kind.' + k, { electricity: 'Electricity', fuel: 'Fuel', purchase: 'Purchases', log: 'Edit log' }[k])}</button>`).join('')}</div>
    ${kind === 'log' ? logView() : `<div class="row"><div class="field" style="flex:1 1 14rem"><label for="srch">${t('rec.search', 'Search')}</label><input id="srch" type="search" value="${esc(q)}"></div><label class="check"><input type="checkbox" id="ally" ${allYears ? 'checked' : ''}> ${t('rec.allyears', 'All years')}</label><span class="muted small" id="cnt">${list.length} ${t('rec.rows', 'rows')}</span></div>
    <section class="card">${list.length ? `<div class="table-wrap"><table class="cards"><thead><tr>${cols.map((c) => `<th class="${c[3] ? 'r' : ''}">${esc(t('col.' + c[0], c[1]))}</th>`).join('')}<th>${t('rec.source', 'Source')}</th><th></th></tr></thead><tbody>${list.map((r) => `<tr>${cols.map((c) => `<td class="${c[3] ? 'r' : ''}" data-label="${esc(t('col.' + c[0], c[1]))}">${esc(c[2] ? c[2](r) : r[c[0]] ?? '')}</td>`).join('')}<td data-label="${t('rec.source', 'Source')}"><div class="cell-val"><span>${esc(docName(r))}</span>${r.sample ? '<span class="badge info">sample</span>' : ''}${r.kwhDerived ? '<span class="badge warn">derived</span>' : ''}${kind === 'electricity' && r.pf && r.pf < 0.95 ? '<span class="badge warn">PF&lt;0.95</span>' : ''}${kind === 'purchase' && r.category === 'needs_category' ? '<span class="badge bad">needs category</span>' : ''}</div></td><td data-label="">${edit ? `<div class="cell-val"><button class="btn small" data-edit="${r.id}">${t('common.edit', 'Edit')}</button><button class="btn small danger" data-del="${r.id}">${t('common.delete', 'Delete')}</button></div>` : ''}</td></tr>`).join('')}</tbody></table></div>` : emptyState(t('rec.empty', 'No records here yet'), t('rec.empty.d', 'Upload a bill, receipt or purchase ledger to get started.'), `<a class="btn primary" href="#/upload">${t('tile.upload', 'Upload bills')}</a>`)}</section>`}</div>`;
    $$('[data-tab]', root).forEach((b) => (b.onclick = () => { kind = b.dataset.tab; localStorage.setItem('cl_rec_tab', kind); draw(); }));
    const s = $('#srch', root); if (s) s.oninput = () => { q = s.value; draw(); const n = $('#srch', root); n.focus(); n.setSelectionRange(q.length, q.length); };
    const a = $('#ally', root); if (a) a.onchange = () => { allYears = a.checked; draw(); };
    $$('[data-edit]', root).forEach((b) => (b.onclick = () => editRec(b.dataset.edit)));
    $$('[data-del]', root).forEach((b) => (b.onclick = async () => { if (await confirmDialog({ title: t('rec.del', 'Delete this record?'), body: t('rec.del.d', 'The original document hash is kept in the document list.'), danger: true, ok: t('common.delete', 'Delete') })) { await repo.records.remove(b.dataset.del); toast(t('common.done', 'Done')); rerender(); } }));
  };
  const logView = () => `<section class="card">${log.length ? `<div class="table-wrap"><table class="cards"><thead><tr><th>${t('log.when', 'When')}</th><th>${t('log.who', 'Who')}</th><th>${t('log.field', 'Field')}</th><th>${t('log.old', 'Old')}</th><th>${t('log.new', 'New')}</th></tr></thead><tbody>${log.map((e) => `<tr><td data-label="When">${esc(e.at.replace('T', ' ').slice(0, 16))}</td><td data-label="Who">${esc(e.by)}</td><td data-label="Field">${esc(e.kind)}.${esc(e.field)}</td><td data-label="Old">${esc(e.oldValue ?? '—')}</td><td data-label="New">${esc(e.newValue ?? '—')}</td></tr>`).join('')}</tbody></table></div>` : emptyState(t('log.empty', 'No edits yet'), t('log.empty.d', 'Every change you make to a value is recorded here with old and new value.'))}</section>`;
  async function editRec(id) {
    const rec = [...data.electricity, ...data.fuel, ...data.purchases].find((r) => r.id === id);
    const d = document.createElement('dialog'); d.style.width = 'min(48rem, calc(100vw - 2rem))';
    d.innerHTML = `<form method="dialog" class="stack"><h2>${t('common.edit', 'Edit')}</h2>${fieldsForm(rec.kind, rec, {}, 'x')}<div class="field"><label for="why">${t('rec.why', 'Reason for change (saved in edit log)')}</label><input id="why"></div><div class="err" id="ee" role="alert"></div><div class="btn-row"><button class="btn primary" value="ok">${t('common.save', 'Save')}</button><button class="btn" value="cancel" formnovalidate>${t('common.cancel', 'Cancel')}</button></div></form>`;
    d.querySelector('form').onsubmit = async (e) => { const v = readForm(d, rec.kind, 'x'), errs = validate(rec.kind, v); if (errs.length) { e.preventDefault(); d.querySelector('#ee').textContent = errs.join(' '); return; } await repo.records.update(id, v, S.user.email, d.querySelector('#why').value); toast(t('common.saved', 'Saved')); };
    d.addEventListener('close', () => { d.remove(); if (d.returnValue === 'ok') rerender(); }); document.body.append(d); d.showModal();
  }
  draw();
}

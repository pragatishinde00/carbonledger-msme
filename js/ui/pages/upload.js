import { repo, S, canEdit, setFy } from '../service.js?v=20261220b';
import { $, $$, esc, toast, icon, loadCsvLibs, withBtnLoad } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { fieldsForm, readForm, validate, FIELDS } from '../fields.js?v=20261220b';
import { processFile } from '../../parsers/extract.js?v=20261220b';
import { parseElectricity, overallConfidence } from '../../parsers/electricity.js?v=20261220b';
import { parseFuel, overallFuelConfidence } from '../../parsers/fuel.js?v=20261220b';
import { rowsToPurchases, detectColumns, mapHsn } from '../../core/csv.js?v=20261220b';
import { fyOfDate } from '../../core/units.js?v=20261220b';

const items = []; // processed, awaiting confirmation

async function hsnMap() { return (await repo.hsn.get()) || (await (await fetch(new URL('../../data/hsn_map.json', import.meta.url))).json()); }

/** Save one reviewed item (document + records + edit log). */
export async function saveItem(item, { values, rows, sample = false, by }) {
  const cid = S.company.id;
  const doc = await repo.documents.add(cid, { name: item.name, size: item.size, mime: item.mime || '', sha256: item.sha256, kind: item.kind, sample, ocr: !!item.usedOcr, discom: item.parsed ? item.parsed.discom : null });
  const author = by || S.user.email;
  if (item.kind === 'ledger') {
    const recs = rows.map((r) => ({ ...r, docId: doc.id, sample }));
    await repo.records.addMany(cid, 'purchase', recs); return { doc, count: recs.length };
  }
  const rec = { ...values, docId: doc.id, sample };
  if (item.kind === 'electricity') { if (item.parsed && item.parsed.fields.kwhDerived && Number(values.kwh) === item.parsed.fields.kwh) rec.kwhDerived = true; if (!rec.meter) rec.meter = 'Main meter'; }
  const saved = await repo.records.add(cid, item.kind, rec);
  if (item.parsed) for (const [k, orig] of Object.entries(item.parsed.fields)) { // edit log: parsed value -> confirmed value
    if (k in values && String(values[k] ?? '') !== String(orig ?? '')) await repo.editLog.add({ companyId: cid, recordId: saved.id, kind: item.kind, field: k, oldValue: orig, newValue: values[k], by: author, reason: 'review' });
  }
  return { doc, count: 1 };
}

export async function render(root, { S, rerender }) {
  if (!canEdit()) { root.innerHTML = `<div class="alert info">${t('common.noaccess', 'Your role cannot upload data.')}</div>`; return; }
  let ocrLang = 'eng'; items.length = 0;
  root.innerHTML = `<div class="stack">
  <div class="privacy">${icon('shield', 20)}<span>${t('privacy.long', 'Privacy promise: your bills, receipts and CSVs are read inside your own browser. They are never uploaded. Only extracted numbers and file fingerprints (SHA-256) are stored.')}</span></div>
  <section class="card"><div class="dropzone" id="dz" tabindex="-1">${icon('upload', 40)}<h2 style="margin:0">${t('up.drop', 'Drop files here')}</h2>
    <p class="muted" style="margin:0">${t('up.types', 'Electricity bills, fuel invoices (PDF, JPG, PNG) or a Tally/GST purchase ledger (CSV, XLSX)')}</p>
    <div class="btn-row" style="justify-content:center"><label class="btn primary" for="pick" style="margin:0">${t('up.choose', 'Choose files')}</label><label class="btn" for="cam" style="margin:0">${t('up.camera', 'Take a photo')}</label><button class="btn" id="manual">${t('up.manual', 'Enter manually')}</button></div>
    <input id="pick" class="sr-only" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,.xlsx,.xls,image/*,application/pdf"><input id="cam" class="sr-only" type="file" accept="image/*" capture="environment">
    <label class="check"><input type="checkbox" id="hin"> ${t('up.hindi', 'Bill has Hindi text (slower scan)')}</label></div></section>
  ${repo.kind === 'local' ? `<section class="card"><div class="row between"><div><h2 style="margin:0">${t('up.sample', 'Try the sample company')}</h2><p class="muted small" style="margin:0">${t('up.sample.d', '12 months of bills, diesel receipts and a Tally CSV for a fictional Pune auto-parts MSME.')}</p></div><button class="btn" id="sample">${t('up.sample.go', 'Load sample data')}</button></div><div id="sprog" class="stack" style="margin-top:.75rem"></div></section>` : ''}
  <div id="queue" class="stack" aria-live="polite"></div></div>`;
  const q = $('#queue', root);

  const draw = () => {
    q.innerHTML = items.map((it, i) => reviewCard(it, i)).join('');
    if (items.length > 1) q.insertAdjacentHTML('afterbegin', `<div class="btn-row"><button class="btn primary" id="all">${t('up.confirmall', 'Confirm all')} (${items.filter((x) => x.kind !== 'unknown' && !x.done).length})</button></div>`);
    wire();
  };
  const reviewCard = (it, i) => {
    if (it.busy) return `<section class="card" data-i="${i}"><div class="row"><span class="spinner" aria-hidden="true"></span><strong>${esc(it.name)}</strong></div><div class="progress" style="margin:.6rem 0"><i style="width:${Math.round((it.progress || 0) * 100)}%"></i></div><span class="muted small"><span class="status-txt">${esc(it.status || t('up.reading', 'Reading…'))}</span> <span class="pct">${it.progress > 0 ? Math.round(it.progress * 100) + '%' : ''}</span></span></section>`;
    if (it.done) return `<section class="card" data-i="${i}"><div class="row between"><div class="row"><span class="badge ok">${t('up.saved', 'Saved')}</span><strong>${esc(it.name)}</strong><span class="muted small">${esc(it.doneMsg || '')}</span></div>${it.doneFy != null && it.doneFy !== S.fy ? `<button class="btn small" data-fy="${it.doneFy}">Switch to FY ${it.doneFy}-${String(it.doneFy + 1).slice(2)}</button>` : ''}</div></section>`;
    const flags = (it.parsed ? it.parsed.flags : []).map((f) => ({ only_kvah: ['bad', t('flag.onlykvah', 'This bill shows only kVAh. Carbon needs kWh (active energy). Please enter the kWh reading from the bill.')], kwh_derived: ['warn', t('flag.derived', 'kWh was derived as kVAh × power factor. It is marked "derived".')], low_pf: ['warn', t('flag.lowpf', 'Power factor is below 0.95 — there may be a reactive-power penalty risk.')], no_period: ['warn', t('flag.noperiod', 'Billing period not found. Please enter it.')], no_energy: ['bad', t('flag.noenergy', 'No energy reading found.')], kwh_gt_kvah: ['warn', t('flag.kwhgt', 'kWh is larger than kVAh — please check both.')], unknown_fuel: ['warn', t('flag.fuel', 'Fuel type not recognised.')], no_quantity: ['bad', t('flag.qty', 'Quantity not found.')] }[f])).filter(Boolean);
    const ocrTip = it.usedOcr && ((it.parsed && it.parsed.flags && it.parsed.flags.includes('no_energy')) || (it.confidence || 0) < 0.9) ? `<div class="alert info small">${t('up.ocrtip', 'Tip: Low-resolution screenshots (like chat/WhatsApp copies) can blur small table numbers. Upload the original bill PDF or clear photo for better accuracy, or type the missing value below.')}</div>` : '';
    const dup = it.dup ? `<div class="alert warn">${esc(it.dup)}</div>` : '';
    const head = `<div class="row between"><div><strong>${esc(it.name)}</strong> <span class="chip">${esc(it.kind)}${it.parsed && it.parsed.discomName ? ' · ' + esc(it.parsed.discomName) : ''}</span> ${it.usedOcr ? `<span class="badge info">OCR</span>` : ''}</div><span class="badge ${it.confidence >= 0.95 ? 'ok' : 'warn'}">${Math.round((it.confidence || 0) * 100)}% ${t('up.conf', 'confidence')}</span></div><div class="hash muted">SHA-256: ${esc(it.sha256)}</div>`;
    const actions = `<div class="btn-row"><button class="btn primary" data-ok="${i}">${t('up.confirm', 'Confirm & save')}</button><button class="btn" data-skip="${i}">${t('up.discard', 'Discard')}</button></div><div class="err" id="e${i}" role="alert"></div>`;
    if (it.kind === 'ledger') return ledgerCard(it, i, head, actions);
    if (it.kind === 'unknown') return `<section class="card stack" data-i="${i}">${head}<div class="alert warn">${t('up.unknown', 'We could not automatically detect the bill type. Choose a type below to review it, or use "Enter manually".')}</div>${it.previewCanvas || it.text ? `<div class="preview" data-pv="${i}"></div>` : ''}<div class="btn-row"><button class="btn primary" data-as="${i}:electricity">${t('up.aselec', 'Read as electricity bill')}</button><button class="btn" data-as="${i}:fuel">${t('up.asfuel', 'Read as fuel invoice')}</button><button class="btn" data-skip="${i}">${t('up.discard', 'Discard')}</button></div></section>`;
    return `<section class="card stack" data-i="${i}">${head}${dup}${ocrTip}${flags.map(([k, m]) => `<div class="alert ${k}">${esc(m)}</div>`).join('')}<div class="review"><div class="preview" data-pv="${i}"></div><div>${fieldsForm(it.kind, it.values, it.parsed.confidence, 'r' + i)}</div></div>${actions}</section>`;
  };
  const ledgerCard = (it, i, head, actions) => {
    const cols = it.columns, need = ['date', 'value'].filter((k) => !(k in cols.map));
    const names = { date: 'Date', party: 'Supplier', item: 'Item', hsn: 'HSN/SAC', qty: 'Quantity', unit: 'Unit', value: 'Taxable value' };
    const mapUi = `<div class="form-grid">${Object.keys(names).map((k) => `<div class="field"><label for="m${i}-${k}">${names[k]}</label><select id="m${i}-${k}" data-map="${i}:${k}"><option value="">—</option>${it.headers.map((h, ix) => `<option value="${ix}" ${cols.map[k] === ix ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div>`;
    const need2 = it.purchases.filter((p) => p.category === 'needs_category');
    const cats = FIELDS.purchase[7][4];
    return `<section class="card stack" data-i="${i}">${head}<div class="alert ${need.length ? 'bad' : 'info'}">${t('up.ledger', '{n} purchase rows found. {m} need a material category.', { n: it.purchases.length, m: need2.length })}</div>
    <details ${need.length ? 'open' : ''}><summary>${t('up.mapcols', 'Column mapping')}</summary>${mapUi}</details>
    ${need2.length ? `<details open><summary>${t('up.needcat', 'Needs category')} (${need2.length})</summary><div class="table-wrap"><table class="cards"><thead><tr><th>${t('fld.item', 'Item')}</th><th>HSN</th><th class="r">${t('fld.value', 'Value')}</th><th>${t('fld.category', 'Category')}</th></tr></thead><tbody>${need2.slice(0, 60).map((p) => `<tr><td data-label="Item">${esc(p.item || p.party)}</td><td data-label="HSN">${esc(p.hsn)}</td><td class="r" data-label="Value">${p.value ?? ''}</td><td data-label="Category"><select data-cat="${i}:${it.purchases.indexOf(p)}" aria-label="${t('fld.category', 'Category')}">${cats.map((c) => `<option>${c}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div></details>` : ''}
    <div class="table-wrap"><table class="cards"><thead><tr><th>${t('fld.date', 'Date')}</th><th>${t('fld.party', 'Supplier')}</th><th>${t('fld.item', 'Item')}</th><th class="r">${t('fld.qty', 'Qty')}</th><th class="r">${t('fld.value', 'Value')}</th><th>${t('fld.category', 'Category')}</th></tr></thead><tbody>${it.purchases.slice(0, 8).map((p) => `<tr><td data-label="Date">${esc(p.date)}</td><td data-label="Supplier">${esc(p.party)}</td><td data-label="Item">${esc(p.item)}</td><td class="r" data-label="Qty">${p.qty ?? ''} ${esc(p.unit)}</td><td class="r" data-label="Value">${p.value ?? ''}</td><td data-label="Category">${esc(p.category)}</td></tr>`).join('')}</tbody></table></div><p class="muted small">${t('up.first8', 'Showing the first 8 rows.')}</p>${actions}</section>`;
  };

  async function recomputeLedger(it) {
    const map = await hsnMap(); it.purchases = rowsToPurchases(it.rows, it.columns.map, map);
  }
  async function prepare(it) {
    if (it.kind === 'electricity' || it.kind === 'fuel') { it.values = { ...it.parsed.fields }; if (it.kind === 'electricity' && !it.values.meter) it.values.meter = 'Main meter';
      const cid = S.company.id, same = await repo.documents.findByHash(cid, it.sha256);
      if (same) it.dup = t('up.dup.hash', 'This exact file was already uploaded as "{n}".', { n: same.name });
      else if (it.kind === 'electricity' && it.values.consumerNo && it.values.periodStart) { const ex = (await repo.records.list(cid, 'electricity')).find((r) => r.consumerNo === it.values.consumerNo && r.periodStart === it.values.periodStart); if (ex) it.dup = t('up.dup.bill', 'A bill for this consumer and period already exists.'); } }
    if (it.kind === 'ledger') await recomputeLedger(it);
  }
  function wire() {
    items.forEach((it, i) => { const pv = $(`[data-pv="${i}"]`, q); if (pv) { if (it.previewCanvas) pv.append(it.previewCanvas); const pre = document.createElement('pre'); pre.textContent = it.text; pv.append(pre); if (it.previewCanvas) { pre.hidden = true; const b = document.createElement('button'); b.className = 'btn small'; b.textContent = t('up.showtext', 'Show extracted text'); b.onclick = () => { pre.hidden = !pre.hidden; }; pv.prepend(b); } } });
    $$('[data-fy]', q).forEach((b) => (b.onclick = () => { setFy(+b.dataset.fy); location.hash = '#/dashboard'; }));
    $$('[data-as]', q).forEach((b) => (b.onclick = async () => { const [i, kind] = b.dataset.as.split(':'); const it = items[+i]; it.kind = kind; it.parsed = kind === 'electricity' ? parseElectricity(it.text || '') : parseFuel(it.text || ''); it.confidence = kind === 'electricity' ? overallConfidence(it.parsed) : overallFuelConfidence(it.parsed); if (it.usedOcr) it.confidence = Math.min(it.confidence || 0, 0.9); await prepare(it); draw(); }));
    $$('[data-ok]', q).forEach((b) => (b.onclick = () => withBtnLoad(b, t('common.saving', 'Saving…'), () => confirmOne(+b.dataset.ok))));
    $$('[data-skip]', q).forEach((b) => (b.onclick = () => { items.splice(+b.dataset.skip, 1); draw(); }));
    $$('[data-map]', q).forEach((s) => (s.onchange = async () => { const [i, k] = s.dataset.map.split(':'); const it = items[+i]; if (s.value === '') delete it.columns.map[k]; else it.columns.map[k] = +s.value; await recomputeLedger(it); draw(); }));
    $$('[data-cat]', q).forEach((s) => (s.onchange = () => { const [i, j] = s.dataset.cat.split(':'); items[+i].purchases[+j].category = s.value; }));
    const all = $('#all', q); if (all) all.onclick = () => withBtnLoad(all, t('common.saving', 'Saving…'), async () => { for (let i = 0; i < items.length; i++) if (!items[i].done && items[i].kind !== 'unknown' && !items[i].busy) await confirmOne(i, true); draw(); });
  }
  async function confirmOne(i, quiet) {
    const it = items[i], err = $(`#e${i}`, q);
    try {
      if (it.kind === 'ledger') { const n = it.purchases.filter((p) => p.date); const r = await saveItem(it, { rows: n }); it.done = true; it.doneMsg = t('up.rows', '{n} rows', { n: r.count }); }
      else {
        const v = readForm($(`[data-i="${i}"]`, q), it.kind, 'r' + i), errs = validate(it.kind, v);
        if (errs.length) { if (err) err.textContent = errs.join(' '); return; }
        if (it.dup && !quiet && !it.dupOk) { it.dupOk = true; if (err) err.textContent = t('up.dup.again', 'Possible duplicate. Press Confirm again to save anyway.'); return; }
        if (it.dup && quiet) return;
        await saveItem(it, { values: v }); it.done = true; const fy = it.kind === 'electricity' ? fyOfDate(v.periodStart) : fyOfDate(v.date); if (fy != null && fy !== S.fy) { it.doneFy = fy; it.doneMsg = t('up.otherfy', 'Belongs to FY {fy}-{n}; switch year to see it.', { fy, n: String(fy + 1).slice(2) }); }
      }
      if (!quiet) { toast(t('up.saved', 'Saved')); draw(); }
    } catch (e) { toast(e.message, 'bad'); }
  }

  async function ingest(files) {
    for (const f of files) {
      const it = { name: f.name, size: f.size, busy: true, progress: 0 }; items.push(it); draw();
      try {
        const r = await processFile(f, { lang: ocrLang, onProgress: (p, status) => { it.progress = p; if (status) it.status = status; const pct = Math.round(p * 100), card = $(`[data-i="${items.indexOf(it)}"]`, q); const bar = card && $('.progress i', card); if (bar) bar.style.width = pct + '%'; const st = card && $('.status-txt', card); if (st && status) st.textContent = status; const txt = card && $('.pct', card); if (txt) txt.textContent = pct > 0 ? pct + '%' : ''; } });
        Object.assign(it, r, { busy: false }); await prepare(it);
      } catch (e) { console.error(e); Object.assign(it, { busy: false, kind: 'unknown', sha256: '', text: '', parsed: null, confidence: 0 }); toast(`${f.name}: ${e.message}`, 'bad'); }
      draw();
    }
  }
  const dz = $('#dz', root);
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => ingest([...e.dataTransfer.files]));
  $('#pick', root).onchange = (e) => { ingest([...e.target.files]); e.target.value = ''; };
  $('#cam', root).onchange = (e) => { ingest([...e.target.files]); e.target.value = ''; };
  $('#hin', root).onchange = (e) => { ocrLang = e.target.checked ? 'eng+hin' : 'eng'; };

  $('#manual', root).onclick = (e) => { e.preventDefault(); manualEntry(root, rerender); };

  const sampleBtn = $('#sample', root);
  if (sampleBtn) sampleBtn.onclick = async (e) => {
    const btn = e.target; btn.disabled = true; const prog = $('#sprog', root);
    prog.innerHTML = `<div class="progress"><i id="sbar"></i></div><div class="small muted" id="stxt">…</div>`;
    try {
      const man = await (await fetch(new URL('../../../samples/manifest.json', import.meta.url))).json(); let n = 0, bundle = null;
      await repo.records.removeSample(S.company.id);
      for (const path of man.files) {
        $('#stxt', root).textContent = path;
        const type = path.endsWith('.pdf') ? 'application/pdf' : 'text/csv';
        let blob = null;
        try { const res = await fetch(new URL('../../../samples/' + path, import.meta.url)); if (res.ok && res.status !== 204) blob = await res.blob(); } catch {}
        if (!blob || !blob.size) { // Firefox PDF fetch fallback: byte-identical base64 bundle
          bundle ||= await (await fetch(new URL('../../../samples/bundle.json', import.meta.url))).json();
          const bin = atob(bundle[path]), bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          blob = new Blob([bytes], { type });
        }
        const f = new File([blob], path.split('/').pop(), { type });
        const it = await processFile(f, {}); await prepare(it);
        if (it.kind === 'ledger') await saveItem(it, { rows: it.purchases, sample: true });
        else if (it.parsed && !validate(it.kind, it.values).length) await saveItem(it, { values: it.values, sample: true });
        n++; $('#sbar', root).style.width = Math.round((n / man.files.length) * 100) + '%';
      }
      await repo.companies.save({ ...S.company, revenue: S.company.revenue || 184000000, output: S.company.output || 1250000, outputUnit: S.company.outputUnit || 'components' });
      toast(t('up.sample.done', 'Sample data loaded'));
      prog.innerHTML = `<div class="alert ok">${t('up.sample.done', 'Sample data loaded')} · <a href="#/dashboard">${t('nav.dashboard', 'Emissions Dashboard')}</a></div>`;
    } catch (er) { console.error(er); toast(er.message, 'bad'); prog.innerHTML = ''; }
    btn.disabled = false;
  };
  draw();
}

function manualEntry(root, rerender) {
  const d = document.createElement('dialog'); let kind = 'electricity';
  const draw = () => {
    d.innerHTML = `<form method="dialog" class="stack"><h2>${t('up.manual', 'Enter manually')}</h2><div class="field"><label for="mk">${t('up.type', 'What are you adding?')}</label><select id="mk"><option value="electricity" ${kind === 'electricity' ? 'selected' : ''}>${t('kind.electricity', 'Electricity bill')}</option><option value="fuel" ${kind === 'fuel' ? 'selected' : ''}>${t('kind.fuel', 'Fuel purchase')}</option><option value="purchase" ${kind === 'purchase' ? 'selected' : ''}>${t('kind.purchase', 'Material purchase')}</option></select></div>${fieldsForm(kind, kind === 'electricity' ? { meter: 'Main meter' } : kind === 'fuel' ? { fuelType: 'diesel', unit: 'L' } : { category: 'steel', unit: 'kg' }, {}, 'm')}<div class="err" id="me" role="alert"></div><div class="btn-row"><button class="btn primary" value="ok">${t('common.save', 'Save')}</button><button class="btn" value="cancel" formnovalidate>${t('common.cancel', 'Cancel')}</button></div></form>`;
    d.querySelector('#mk').onchange = (e) => { kind = e.target.value; draw(); };
    d.querySelector('form').onsubmit = async (e) => { const v = readForm(d, kind, 'm'), errs = validate(kind, v); if (errs.length) { e.preventDefault(); d.querySelector('#me').textContent = errs.join(' '); return; }
      await repo.records.add(S.company.id, kind, { ...v, manual: true }); toast(t('common.saved', 'Saved')); };
  };
  d.addEventListener('close', () => d.remove()); document.body.append(d); draw(); d.showModal();
}

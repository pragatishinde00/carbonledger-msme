import { repo, S, footprintFor, canEdit } from '../service.js?v=20261220b';
import { $, $$, esc, emptyState, toast, download, sha256, loadZip, withBtnLoad } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';
import { buildPassportPayload, payloadHash } from '../../core/passport.js?v=20261220b';
import { randomPassportId } from '../../data/repository.js?v=20261220b';
import { verifyUrl } from '../pdf.js?v=20261220b';

export async function render(root, { rerender }) {
  const { fp, data, factorSet } = await footprintFor();
  const list = await repo.passports.list(S.company.id), links = await repo.links.forSupplier(S.company.id);
  const buyers = await Promise.all(links.map(async (l) => ({ link: l, company: await repo.companies.get(l.buyerId) })));
  const has = data.electricity.length + data.fuel.length + data.purchases.length > 0;
  root.innerHTML = `<div class="stack">
  <section class="card"><h2>${t('pp.new', 'Create a Buyer Passport')}</h2><p>${t('pp.d', 'A self-declared, evidence-linked disclosure aligned to BRSR Core value-chain reporting fields. It is not a government certificate or third-party verification.')}</p>
  ${has ? `<div class="grid"><div class="kpi"><span class="label">${t('pp.period', 'Period')}</span><span class="value" style="font-size:var(--fs-l)">FY ${S.fy}-${String(S.fy + 1).slice(2)}</span></div><div class="kpi"><span class="label">${t('kpi.total', 'Total emissions')}</span><span class="value" style="font-size:var(--fs-l)">${(fp.totalKg / 1000).toFixed(2)} tCO₂e</span></div><div class="kpi"><span class="label">${t('kpi.dq', 'Data quality score')}</span><span class="value" style="font-size:var(--fs-l)">${fp.dataQuality.score}/100</span></div><div class="kpi"><span class="label">${t('kpi.complete', 'Data completeness')}</span><span class="value" style="font-size:var(--fs-l)">${fp.completeness}%</span></div></div>
  ${fp.completeness < 100 ? `<div class="alert warn" style="margin-top:1rem">${t('pp.incomplete', 'Some months are missing. The passport will say so honestly.')}</div>` : ''}
  <div class="btn-row" style="margin-top:1rem">${canEdit() ? `<button class="btn primary" id="gen">${t('pp.gen', 'Generate passport (PDF + JSON)')}</button>` : ''}</div>` : emptyState(t('pp.nodata', 'No data for this year'), t('pp.nodata.d', 'Upload bills first.'), `<a class="btn primary" href="#/upload">${t('tile.upload', 'Upload bills')}</a>`)}</section>
  <section class="card"><h2>${t('pp.hist', 'Passport history')}</h2>${list.length ? `<div class="table-wrap"><table class="cards"><thead><tr><th>ID</th><th>${t('pp.period', 'Period')}</th><th class="r">tCO₂e</th><th>${t('pp.created', 'Created')}</th><th>${t('pp.share', 'Share with buyers')}</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td data-label="ID" class="hash">${esc(p.id)}</td><td data-label="Period">${esc(p.public.period.label)}</td><td class="r" data-label="tCO₂e">${p.public.emissions.total_tCO2e.toFixed(2)}</td><td data-label="Created">${esc(p.createdAt.slice(0, 10))}</td><td data-label="Share">${buyers.length ? buyers.map((b) => `<label class="check"><input type="checkbox" data-share="${p.id}:${b.company.id}" ${(p.sharedWith || []).includes(b.company.id) ? 'checked' : ''}> ${esc(b.company.name)}</label>`).join('') : `<span class="muted small">${t('pp.nobuyers', 'No linked buyers yet — create an invite code in Team & Roles.')}</span>`}</td><td data-label=""><div class="btn-row"><button class="btn small" data-pdf="${p.id}">PDF</button><button class="btn small" data-json="${p.id}">JSON</button><button class="btn small" data-zip="${p.id}">${t('pp.zip', 'Evidence ZIP')}</button><a class="btn small" href="${verifyUrl(p.id)}" target="_blank" rel="noopener">${t('pp.verify', 'Verify page')}</a></div></td></tr>`).join('')}</tbody></table></div>` : `<p class="muted">${t('pp.none', 'No passports yet.')}</p>`}</section>
  <section class="card"><h2>${t('pp.zip.t', 'Evidence pack')}</h2><p class="muted small">${t('pp.zip.d', 'Choose the original bill files from your computer. Files whose fingerprint matches the passport are bundled with the PDF and JSON in one ZIP. Nothing is uploaded.')}</p><label class="btn" for="zf">${t('pp.zip.pick', 'Choose original files')}</label><input class="sr-only" id="zf" type="file" multiple><span class="small muted" id="zn"></span></section></div>`;
  let picked = []; $('#zf', root).onchange = (e) => { picked = [...e.target.files]; $('#zn', root).textContent = ` ${picked.length} ${t('pp.files', 'files selected')}`; };
  const gen = $('#gen', root);
  if (gen) gen.onclick = () => withBtnLoad(gen, t('common.generating', 'Generating passport…'), async () => {
    try {
      const editLog = await repo.editLog.list(S.company.id), plan = await repo.upgrades.list(S.company.id);
      const docs = data.documents.filter((d) => [...data.electricity, ...data.fuel, ...data.purchases].some((r) => r.docId === d.id));
      const id = randomPassportId();
      const payload = buildPassportPayload({ id, company: S.company, fy: S.fy, fp, factorSet, documents: docs, editLog, plan, generatedAt: new Date().toISOString() });
      payload.integrity = { algorithm: 'SHA-256 over canonical JSON without this field', value: await payloadHash(payload, (b) => sha256(b)) };
      await repo.passports.create(S.company.id, { id, fy: S.fy, public: payload });
      const { passportPdf } = await import('../pdf.js?v=20261220b'); const pdf = await passportPdf(payload);
      download(`passport-${id}.pdf`, pdf.output('blob')); setTimeout(() => download(`passport-${id}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })), 400);
      toast(t('pp.done', 'Passport created')); setTimeout(rerender, 900);
    } catch (e) { console.error(e); toast(e.message, 'bad'); }
  });
  $$('[data-pdf]', root).forEach((b) => (b.onclick = () => withBtnLoad(b, 'PDF…', async () => { const p = list.find((x) => x.id === b.dataset.pdf); const { passportPdf } = await import('../pdf.js?v=20261220b'); download(`passport-${p.id}.pdf`, (await passportPdf(p.public)).output('blob')); })));
  $$('[data-json]', root).forEach((b) => (b.onclick = () => { const p = list.find((x) => x.id === b.dataset.json); download(`passport-${p.id}.json`, new Blob([JSON.stringify(p.public, null, 2)], { type: 'application/json' })); }));
  $$('[data-zip]', root).forEach((b) => (b.onclick = () => withBtnLoad(b, t('common.zipping', 'Packing…'), async () => {
    const p = list.find((x) => x.id === b.dataset.zip), JSZip = await loadZip(), zip = new JSZip(), { passportPdf } = await import('../pdf.js?v=20261220b');
    zip.file(`passport-${p.id}.pdf`, (await passportPdf(p.public)).output('arraybuffer')); zip.file(`passport-${p.id}.json`, JSON.stringify(p.public, null, 2));
    const known = new Set(p.public.documents.map((d) => d.sha256)); let n = 0;
    for (const f of picked) { const buf = await f.arrayBuffer(); if (known.has(await sha256(buf))) { zip.file('evidence/' + f.name, buf); n++; } }
    download(`evidence-pack-${p.id}.zip`, await zip.generateAsync({ type: 'blob' })); toast(t('pp.zip.ok', 'Evidence pack ready ({n} original files included)', { n }));
  })));
  $$('[data-share]', root).forEach((c) => (c.onchange = async () => { const [pid, bid] = c.dataset.share.split(':'); await repo.passports.share(pid, bid, c.checked); toast(t('common.saved', 'Saved')); }));
}

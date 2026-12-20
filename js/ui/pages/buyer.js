import { repo, S } from '../service.js?v=20261220b';
import { $, $$, esc, emptyState, toast, download, fmtN, withBtnLoad, confirmDialog } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';

export async function render(root, { rerender }) {
  const links = await repo.links.forBuyer(S.company.id), shared = await repo.passports.sharedWithBuyer(S.company.id);
  const rows = await Promise.all(links.map(async (l) => {
    const c = await repo.companies.get(l.supplierId); const ps = shared.filter((p) => p.companyId === c.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { link: l, c, p: ps[0] || null };
  }));
  root.innerHTML = `<div class="stack"><section class="card"><h2>${t('by.link', 'Link a supplier')}</h2><form id="f" class="row" style="align-items:end"><div class="field" style="flex:1 1 14rem"><label for="code">${t('by.code', 'Invite code from your supplier')}</label><input id="code" maxlength="8" style="text-transform:uppercase" autocomplete="off"></div><button class="btn primary">${t('by.linkbtn', 'Link supplier')}</button></form><div id="msg" class="err" role="alert"></div></section>
  <section class="card"><div class="row between"><h2 style="margin:0">${t('by.title', 'My suppliers')}</h2>${rows.some((r) => r.p) ? `<div class="btn-row"><button class="btn" id="csv">${t('by.csv', 'Download CSV')}</button><button class="btn" id="json">${t('by.json', 'Download JSON')}</button></div>` : ''}</div>
  ${rows.length ? `<div class="table-wrap"><table class="cards"><thead><tr><th>${t('by.supplier', 'Supplier')}</th><th>${t('by.status', 'Status')}</th><th class="r">${t('by.int', 'tCO₂e per ₹ lakh')}</th><th class="r">${t('by.total', 'Total tCO₂e')}</th><th>${t('by.missing', 'Missing data')}</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td data-label="Supplier">${esc(r.c.name)}<div class="small muted">${esc(r.c.state || '')} · ${esc(r.c.sector || '')}</div></td><td data-label="Status"><span class="badge ${r.p ? 'ok' : 'warn'}">${r.p ? t('by.shared', 'Passport shared') : t('by.waiting', 'Waiting for passport')}</span></td><td class="r" data-label="Intensity">${r.p && r.p.public.intensity.tCO2e_per_INR_lakh != null ? fmtN(r.p.public.intensity.tCO2e_per_INR_lakh, 3) : '—'}</td><td class="r" data-label="Total">${r.p ? fmtN(r.p.public.emissions.total_tCO2e, 2) : '—'}</td><td data-label="Missing">${r.p ? (r.p.public.dataQuality.completeness_pct < 100 ? `${12 - r.p.public.dataQuality.months_with_electricity} ${t('by.months', 'months of bills')}` : t('by.none', 'None')) : '—'}</td><td data-label=""><div class="cell-val">${r.p ? `<a class="btn small" href="${new URL('../../../verify.html?id=' + r.p.id, import.meta.url).href}" target="_blank" rel="noopener">${t('pp.verify', 'Verify page')}</a>` : ''}<button class="btn small danger" data-unlink="${esc(r.c.id)}" data-name="${esc(r.c.name)}">${t('by.unlink', 'Unlink')}</button></div></td></tr>`).join('')}</tbody></table></div>` : emptyState(t('by.empty', 'No suppliers linked yet'), t('by.empty.d', 'Ask a supplier for an invite code (Team & Roles) and enter it above.'))}</section></div>`;
  $('#f', root).addEventListener('submit', (e) => { e.preventDefault(); withBtnLoad(e.submitter || $('button', e.currentTarget), t('common.linking', 'Linking…'), async () => { try { await repo.invites.redeem(S.company.id, $('#code', root).value); toast(t('by.linked', 'Supplier linked')); rerender(); } catch (er) { $('#msg', root).textContent = er.message; } }); });
  const std = rows.filter((r) => r.p).map((r) => ({ supplier: r.c.name, gstin: r.c.gstin || '', period: r.p.public.period.label, scope1_tCO2e: r.p.public.emissions.scope1_tCO2e, scope2_tCO2e: r.p.public.emissions.scope2_tCO2e, scope3_tCO2e: r.p.public.emissions.scope3_tCO2e, total_tCO2e: r.p.public.emissions.total_tCO2e, tCO2e_per_INR_lakh: r.p.public.intensity.tCO2e_per_INR_lakh, data_quality_score: r.p.public.dataQuality.score, completeness_pct: r.p.public.dataQuality.completeness_pct, factor_version: r.p.public.factorVersion, passport_id: r.p.id }));
  $('#csv', root)?.addEventListener('click', () => { const h = Object.keys(std[0]); download('suppliers-standardized.csv', new Blob([[h.join(','), ...std.map((r) => h.map((k) => JSON.stringify(r[k] ?? '')).join(','))].join('\n')], { type: 'text/csv' })); });
  $('#json', root)?.addEventListener('click', () => download('suppliers-standardized.json', new Blob([JSON.stringify(std, null, 2)], { type: 'application/json' })));
  $$('[data-unlink]', root).forEach((b) => (b.onclick = async () => {
    if (await confirmDialog({ title: t('by.unlink.q', 'Unlink supplier?'), body: b.dataset.name, danger: true, ok: t('by.unlink', 'Unlink') })) {
      await repo.links.remove(S.company.id, b.dataset.unlink);
      toast(t('common.done', 'Done'));
      rerender();
    }
  }));
}

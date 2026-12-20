import { repo, S } from '../service.js?v=20261220b';
import { $, $$, esc, toast, formDialog, confirmDialog } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';

export async function render(root, { rerender }) {
  let tab = sessionStorage.getItem('cl_adm') || 'factors';
  const draw = async () => {
    const tabs = ['factors', 'benchmarks', 'hsn', 'users', 'companies'];
    root.innerHTML = `<div class="stack"><div class="tabs" role="tablist">${tabs.map((k) => `<button class="btn ${k === tab ? 'primary' : ''}" role="tab" aria-selected="${k === tab}" data-tab="${k}">${t('adm.' + k, { factors: 'Emission factors', benchmarks: 'Benchmarks', hsn: 'HSN map', users: 'Users', companies: 'Companies' }[k])}</button>`).join('')}</div><div id="pane"></div></div>`;
    $$('[data-tab]', root).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; sessionStorage.setItem('cl_adm', tab); draw(); }));
    await panes[tab]($('#pane', root));
  };
  const panes = {
    async factors(p) {
      const list = await repo.factors.list(), def = await repo.factors.getDefaultId(), cur = list.find((f) => f.id === def) || list[0];
      p.innerHTML = `<section class="card stack"><div class="row between"><h2 style="margin:0">${t('adm.fv', 'Factor versions')}</h2><button class="btn primary" id="newv">${t('adm.newv', 'Add new version')}</button></div>
      <div class="table-wrap"><table class="cards"><thead><tr><th>ID</th><th>${t('adm.label', 'Label')}</th><th>${t('adm.factors', 'Factors')}</th><th>${t('adm.default', 'Default')}</th></tr></thead><tbody>${list.map((f) => `<tr><td data-label="ID">${esc(f.id)}</td><td data-label="Label">${esc(f.label)}</td><td data-label="Factors">${Object.keys(f.factors).length}</td><td data-label="Default">${f.id === def ? `<span class="badge ok">${t('adm.default', 'Default')}</span>` : `<button class="btn small" data-def="${esc(f.id)}">${t('adm.setdef', 'Make default')}</button>`}</td></tr>`).join('')}</tbody></table></div>
      <h3>${t('adm.cur', 'Factors in')} ${esc(cur.id)}</h3><div class="table-wrap"><table class="cards"><thead><tr><th>Key</th><th class="r">Value</th><th>Unit</th><th>Source</th></tr></thead><tbody>${Object.entries(cur.factors).map(([k, f]) => `<tr><td data-label="Key">${esc(k)}</td><td class="r" data-label="Value">${f.value}</td><td data-label="Unit">${esc(f.unit)}</td><td data-label="Source">${esc(f.name)}</td></tr>`).join('')}</tbody></table></div>
      <p class="hint">${t('adm.note', 'Saved reports keep the factor version they were calculated with. New versions never change old reports.')}</p></section>`;
      $$('[data-def]', p).forEach((b) => (b.onclick = async () => { await repo.factors.setDefaultId(b.dataset.def); toast(t('common.saved', 'Saved')); rerender(); }));
      $('#newv', p).onclick = async () => {
        const v = await formDialog({ title: t('adm.newv', 'Add new version'), bodyHtml: `<div class="field"><label for="vid">ID</label><input id="vid" name="id" required placeholder="2027.1"></div><div class="field"><label for="vl">${t('adm.label', 'Label')}</label><input id="vl" name="label" required></div><div class="field"><label for="gv">Grid factor (kgCO₂e/kWh)</label><input id="gv" name="grid" type="number" step="0.001" min="0" required value="${cur.factors.grid_in.value}"></div><div class="field"><label for="gs">Source / citation</label><input id="gs" name="src" required></div><p class="hint">All other factors are copied from the current default and can be changed in a later version.</p>` });
        if (!v) return; if (list.some((f) => f.id === v.id)) return toast('ID already exists', 'bad');
        const nf = JSON.parse(JSON.stringify(cur.factors)); nf.grid_in = { ...nf.grid_in, value: +v.grid, name: v.src, year: new Date().getFullYear() };
        await repo.factors.saveVersion({ id: v.id, label: v.label, createdAt: new Date().toISOString().slice(0, 10), factors: nf }); toast(t('common.saved', 'Saved')); rerender();
      };
    },
    async benchmarks(p) {
      const list = (await repo.benchmarks.list()).filter((b) => !b.contribution), contrib = (await repo.benchmarks.list()).filter((b) => b.contribution);
      p.innerHTML = `<section class="card stack"><div class="row between"><h2 style="margin:0">${t('adm.benchmarks', 'Benchmarks')} <span class="badge warn">illustrative</span></h2><button class="btn primary" id="addb">${t('adm.add', 'Add')}</button></div><div class="table-wrap"><table class="cards"><thead><tr><th>Cluster</th><th>Sector</th><th class="r">P25</th><th class="r">P50</th><th class="r">P75</th><th></th></tr></thead><tbody>${list.map((b) => `<tr><td data-label="Cluster">${esc(b.cluster)}</td><td data-label="Sector">${esc(b.sector)}</td><td class="r" data-label="P25">${b.p25}</td><td class="r" data-label="P50">${b.p50}</td><td class="r" data-label="P75">${b.p75}</td><td data-label=""><div class="cell-val"><button class="btn small" data-eb="${b.id}">${t('common.edit', 'Edit')}</button><button class="btn small danger" data-db="${b.id}">${t('common.delete', 'Delete')}</button></div></td></tr>`).join('')}</tbody></table></div><p class="hint">${contrib.length} ${t('adm.contrib', 'anonymous contributions received (sector, cluster, size band, intensity only).')}</p></section>`;
      const edit = async (b = { cluster: '', sector: 'other', sizeBand: '10-25 Cr', p10: 3, p25: 5, p50: 7, p75: 10, p90: 14, illustrative: true }) => {
        const v = await formDialog({ title: t('adm.benchmarks', 'Benchmarks'), bodyHtml: `<div class="field"><label for="bc">Cluster</label><input id="bc" name="cluster" required value="${esc(b.cluster)}"></div><div class="field"><label for="bs">Sector</label><input id="bs" name="sector" required value="${esc(b.sector)}"></div><div class="form-grid">${['p10', 'p25', 'p50', 'p75', 'p90'].map((k) => `<div class="field"><label for="b${k}">${k.toUpperCase()}</label><input id="b${k}" name="${k}" type="number" step="0.1" required value="${b[k]}"></div>`).join('')}</div>` });
        if (!v) return; await repo.benchmarks.save({ ...b, cluster: v.cluster, sector: v.sector, p10: +v.p10, p25: +v.p25, p50: +v.p50, p75: +v.p75, p90: +v.p90 }); toast(t('common.saved', 'Saved')); rerender();
      };
      $('#addb', p).onclick = () => edit(); $$('[data-eb]', p).forEach((b) => (b.onclick = () => edit(list.find((x) => x.id === b.dataset.eb)))); $$('[data-db]', p).forEach((b) => (b.onclick = async () => { if (await confirmDialog({ title: t('rec.del', 'Delete?'), body: '', danger: true })) { await repo.benchmarks.remove(b.dataset.db); rerender(); } }));
    },
    async hsn(p) {
      const m = await repo.hsn.get();
      p.innerHTML = `<section class="card stack"><h2>${t('adm.hsn', 'HSN map')}</h2><p class="muted small">${t('adm.hsn.d', 'HSN code prefix → material category. One per line: prefix=category')}</p><div class="field"><label for="hm">${t('adm.hsn', 'HSN map')}</label><textarea id="hm" rows="14" style="font-family:ui-monospace,Consolas,monospace">${esc(Object.entries(m.prefixes).map(([k, v]) => `${k}=${v}`).join('\n'))}</textarea></div><div class="btn-row"><button class="btn primary" id="sv">${t('common.save', 'Save')}</button></div></section>`;
      $('#sv', p).onclick = async () => { const prefixes = {}; for (const line of $('#hm', p).value.split('\n')) { const [k, v] = line.split('=').map((x) => x.trim()); if (k && v && /^\d+$/.test(k) && m.categories.includes(v)) prefixes[k] = v; } await repo.hsn.save({ ...m, prefixes }); toast(t('common.saved', 'Saved')); };
    },
    async users(p) {
      const us = await repo.auth.listUsers();
      p.innerHTML = `<section class="card"><h2>${t('adm.users', 'Users')}</h2><div class="table-wrap"><table class="cards"><thead><tr><th>${t('auth.name', 'Name')}</th><th>${t('auth.email', 'Email')}</th><th>${t('team.role', 'Role')}</th><th>${t('adm.ver', 'Verified')}</th></tr></thead><tbody>${us.map((u) => `<tr><td data-label="Name">${esc(u.name)}</td><td data-label="Email">${esc(u.email)}</td><td data-label="Role"><label class="sr-only" for="r${u.id}">Role</label><select id="r${u.id}" data-role="${u.id}">${['owner', 'accountant', 'buyer', 'admin'].map((r) => `<option ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td><td data-label="Verified">${u.verified ? '✓' : '—'}</td></tr>`).join('')}</tbody></table></div></section>`;
      $$('[data-role]', p).forEach((s) => (s.onchange = async () => {
        if (s.dataset.role === S.user.id && s.value !== 'admin') {
          const ok = await confirmDialog({ title: t('adm.demote', 'Remove your own Admin role?'), body: t('adm.demote.d', 'You will lose access to the Admin Panel until restored in Firebase Console.'), danger: true });
          if (!ok) { s.value = 'admin'; return; }
        }
        await repo.auth.setRole(s.dataset.role, s.value);
        toast(t('common.saved', 'Saved'));
      }));
    },
    async companies(p) {
      const cs = await repo.companies.listAll();
      p.innerHTML = `<section class="card"><h2>${t('adm.companies', 'Companies')} (${cs.length})</h2><div class="table-wrap"><table class="cards"><thead><tr><th>${t('ob.company', 'Company name')}</th><th>Type</th><th>GSTIN</th><th>${t('ob.state', 'State')}</th><th>${t('ob.sector', 'Sector')}</th><th class="r">Members</th></tr></thead><tbody>${cs.map((c) => `<tr><td data-label="Company">${esc(c.name)}</td><td data-label="Type"><span class="chip">${esc(c.type || 'supplier')}</span></td><td data-label="GSTIN" class="hash">${esc(c.gstin || '—')}</td><td data-label="State">${esc(c.state || '—')}</td><td data-label="Sector">${esc(c.sector || '—')}</td><td class="r" data-label="Members">${(c.members || []).length}</td></tr>`).join('')}</tbody></table></div></section>`;
    },
  };
  await draw();
}

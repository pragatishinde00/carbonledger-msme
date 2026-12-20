import { repo, isOwner } from '../service.js?v=20261220b';
import { esc, toast, confirmDialog, withBtnLoad } from '../dom.js?v=20261220b';
import { t } from '../i18n.js?v=20261220b';

export async function render(root, { S, rerender }) {
  const c = await repo.companies.get(S.company.id);
  const owner = isOwner();
  root.innerHTML = `<div class="stack">
  <section class="card">
    <div class="row between"><h2>${t('team.members', 'Team members')}</h2></div>
    <div class="table-wrap"><table class="cards"><thead><tr><th>${t('auth.name', 'Name')}</th><th>${t('auth.email', 'Email')}</th><th>${t('team.role', 'Role')}</th><th></th></tr></thead><tbody>
    ${(c.members || []).map((m) => `<tr><td data-label="${t('auth.name', 'Name')}">${esc(m.name)}</td><td data-label="${t('auth.email', 'Email')}">${esc(m.email)}</td><td data-label="${t('team.role', 'Role')}"><span class="chip">${esc(t('role.' + m.role, m.role))}</span></td><td data-label="">${owner && m.uid !== S.user.id ? `<button class="btn small danger" data-rm="${m.uid}">${t('common.remove', 'Remove')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="hint">${t('team.help', 'Owners can manage team members, company settings and everything else. Accountants can upload, edit records and create passports but cannot manage the team or company settings.')}</p>
  </section>

  ${owner ? `<section class="card stack">
    <h2 style="margin:0">${t('team.teaminv', 'Invite a team member')}</h2>
    <p class="muted small" style="margin:0">${t('team.teaminv.d', 'Create a one-time code for your accountant or co-owner. They enter it when signing up to join this company.')}</p>
    <div class="row" style="align-items:end">
      <div class="field" style="flex:0 1 13rem"><label for="trole">${t('team.role', 'Role')}</label><select id="trole"><option value="accountant">${t('role.accountant', 'Accountant')}</option><option value="owner">${t('role.owner', 'MSME Owner')}</option></select></div>
      <button class="btn primary" id="tgen">${t('team.teaminv.btn', 'Create team invite')}</button>
    </div>
    <div id="tinv"></div>
  </section>` : ''}

  <section class="card stack">
    <h2 style="margin:0">${t('team.invite', 'Invite code for buyers')}</h2>
    <p class="muted small" style="margin:0">${t('team.invite.d', 'Give this code to a buyer so they can link you as a supplier. You choose which passports to share.')}</p>
    <div id="inv"></div>
    <div class="btn-row"><button class="btn" id="gen">${t('team.gen', 'Create invite code')}</button></div>
  </section></div>`;

  const renderCodes = (list, el) => {
    el.innerHTML = list.length ? `<div class="stack" style="gap:.5rem">${list.map((i) => `<div class="row between" style="padding:.5rem .75rem;border:1px solid var(--border);border-radius:var(--radius-s)"><div class="row"><code class="hash" style="font-size:var(--fs-l)">${esc(i.id)}</code>${i.role ? `<span class="chip">${esc(t('role.' + i.role, i.role))}</span>` : ''}</div>${owner ? `<button class="btn small danger" data-rev="${esc(i.id)}">${t('team.revoke', 'Revoke')}</button>` : ''}</div>`).join('')}</div>` : '';
    el.querySelectorAll('[data-rev]').forEach((b) => (b.onclick = async () => {
      if (await confirmDialog({ title: t('team.revoke.q', 'Revoke this invite code?'), body: b.dataset.rev, danger: true })) {
        await repo.invites.revoke(b.dataset.rev);
        toast(t('common.done', 'Done'));
        await drawInv();
      }
    }));
  };

  const drawInv = async () => {
    const all = (await repo.invites.listForCompany(S.company.id)).filter((i) => !i.used);
    renderCodes(all.filter((i) => !i.type || i.type === 'buyer'), root.querySelector('#inv'));
    const tinv = root.querySelector('#tinv');
    if (tinv) renderCodes(all.filter((i) => i.type === 'team'), tinv);
  };
  await drawInv();

  root.querySelector('#gen').onclick = (e) => withBtnLoad(e.currentTarget, t('common.creating', 'Creating…'), async () => {
    await repo.invites.create(S.company.id, { type: 'buyer' });
    await drawInv();
  });
  const tgen = root.querySelector('#tgen');
  if (tgen) tgen.onclick = () => withBtnLoad(tgen, t('common.creating', 'Creating…'), async () => {
    await repo.invites.create(S.company.id, { type: 'team', role: root.querySelector('#trole').value });
    await drawInv();
  });
  root.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
    if (await confirmDialog({ title: t('team.rm', 'Remove member?'), body: t('team.rm.d', 'They will immediately lose access to this company.'), danger: true })) {
      await repo.companies.removeMember(S.company.id, b.dataset.rm);
      toast(t('common.done', 'Done'));
      rerender();
    }
  }));
}

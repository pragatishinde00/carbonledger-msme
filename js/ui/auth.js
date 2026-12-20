// Login / register / verify / forgot / onboarding screens.
import { repo, isDev } from '../data/repository.js?v=20261220b';
import { ACCOUNTS } from '../data/seed.js?v=20261220b';
import { $, esc, toast, logoMark, withBtnLoad } from './dom.js?v=20261220b';
import { t } from './i18n.js?v=20261220b';
import { S, loadSession } from './service.js?v=20261220b';
import { startSessionTimestamp, stopSessionGuard, clearSessionTimestamp, takeExpiredNotice } from './sessionGuard.js?v=20261220b';

export const STATES = ['Andhra Pradesh', 'Delhi', 'Gujarat', 'Haryana', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal', 'Other'];
export const DISCOMS = ['MSEDCL', 'BESCOM', 'TANGEDCO / TNPDCL', 'TPDDL', 'BSES Rajdhani', 'BSES Yamuna', 'UPPCL', 'PSPCL', 'DGVCL', 'MGVCL', 'PGVCL', 'UGVCL', 'Other'];
export const SECTORS = { auto_parts: 'Auto parts', textiles: 'Textiles', packaging: 'Packaging', chemicals: 'Chemicals', food_processing: 'Food processing', engineering: 'Engineering', plastics: 'Plastics', other: 'Other' };
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const shell = (inner) => `<main class="auth page" id="main">
  <aside class="auth-side" aria-label="CarbonLedger overview">
    <a href="../index.html" class="auth-brand">${logoMark()}<span>CarbonLedger <small>MSME</small></span></a>
    <div class="auth-pitch">
      <h2>Factory carbon accounting &amp; ₹ energy savings — in under a minute.</h2>
      <p>Drop your electricity bills, fuel invoices and Tally purchase ledger. Get a buyer-ready disclosure and the upgrades that pay back fastest.</p>
      <ul class="auth-points">
        <li>Active kWh only — never kVAh</li>
        <li>SHA-256 evidence trail &amp; public verify page</li>
        <li>Files stay inside your browser, never uploaded</li>
        <li>English, हिन्दी &amp; मराठी</li>
      </ul>
    </div>
    <p class="auth-foot">Evidence-linked · Privacy-first · Built for Indian MSMEs</p>
  </aside>
  <section class="auth-main"><div class="auth-form stack"><a href="../index.html" class="row auth-mobile-brand" style="text-decoration:none;color:inherit">${logoMark()}<strong style="font-size:var(--fs-l)">CarbonLedger <span class="muted" style="font-weight:400">MSME</span></strong></a>${inner}</div></section>
</main>`;
const field = (id, label, extra = '', type = 'text', attrs = '') => `<div class="field"><label for="${id}">${esc(label)}</label><input id="${id}" name="${id}" type="${type}" ${attrs}>${extra}</div>`;

export function renderLogin(root, go) {
  const dev = isDev();
  const expired = takeExpiredNotice();
  root.innerHTML = shell(`<h1>${t('auth.signin', 'Sign in')}</h1>
  ${expired ? `<div class="alert warn small" id="idle-msg" role="alert">${t('auth.expired', 'For your security, you were signed out after 15 minutes of inactivity. Please sign in again.')}</div>` : ''}
  <form id="f" class="stack" novalidate>
    ${field('email', t('auth.email', 'Email'), '', 'email', 'autocomplete="username" required')}
    ${field('password', t('auth.password', 'Password'), '', 'password', 'autocomplete="current-password" required')}
    <div id="msg" class="err" role="alert"></div>
    <button class="btn primary" type="submit">${t('auth.signin', 'Sign in')}</button>
  </form>
  <div class="row between small"><a href="#/forgot">${t('auth.forgot', 'Forgot password?')}</a><a href="#/register">${t('auth.create', 'Create an account')}</a></div>
  <div class="privacy"><span>${t('privacy.short', 'Your bills are read inside this browser and never uploaded.')}</span></div>
  ${dev ? `<details class="dev-panel" open><summary>${t('auth.quick', 'Quick login (local only)')}</summary><div class="stack" style="margin-top:.75rem">${ACCOUNTS.map((a, i) => `<button class="btn small" data-q="${i}">${esc(a.name)} — ${esc(a.role)}</button>`).join('')}</div></details>` : ''}`);
  const login = async (email, pw, btn) => { await withBtnLoad(btn, t('auth.signingin', 'Signing in…'), async () => { try { await repo.auth.signIn(email, pw); startSessionTimestamp(); await loadSession(); go(S.user.verified ? '#/home' : '#/verify'); } catch (e) { $('#msg', root).textContent = e.message; } }); };
  $('#f', root).addEventListener('submit', (e) => { e.preventDefault(); login($('#email', root).value, $('#password', root).value, e.submitter || $('button[type="submit"]', root)); });
  root.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { const a = ACCOUNTS[b.dataset.q]; login(a.email, a.password, b); }));
}

export function renderRegister(root, go) {
  root.innerHTML = shell(`<h1>${t('auth.create', 'Create an account')}</h1>
  <form id="f" class="stack" novalidate>
    ${field('name', t('auth.name', 'Your name'), '', 'text', 'autocomplete="name" required')}
    ${field('email', t('auth.email', 'Email'), '', 'email', 'autocomplete="email" required')}
    ${field('password', t('auth.password', 'Password'), `<span class="hint">${t('auth.pwhint', 'At least 8 characters')}</span>`, 'password', 'autocomplete="new-password" required minlength="8"')}
    <div class="field"><label for="role">${t('auth.role', 'I am a')}</label><select id="role" name="role"><option value="owner">${t('role.owner', 'MSME Owner')}</option><option value="accountant">${t('role.accountant', 'Accountant')}</option><option value="buyer">${t('role.buyer', 'Buyer (corporate / exporter)')}</option></select></div>
    <div id="msg" class="err" role="alert"></div>
    <button class="btn primary" type="submit">${t('auth.create', 'Create an account')}</button>
  </form><p class="small"><a href="#/login">${t('auth.have', 'Already have an account? Sign in')}</a></p>`);
  $('#f', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('button[type="submit"]', root);
    await withBtnLoad(btn, t('auth.creating', 'Creating account…'), async () => {
      try {
        await repo.auth.signUp({ name: $('#name', root).value.trim(), email: $('#email', root).value, password: $('#password', root).value, role: $('#role', root).value });
        await repo.auth.signIn($('#email', root).value, $('#password', root).value);
        startSessionTimestamp();
        await loadSession();
        go('#/verify');
      } catch (err) { $('#msg', root).textContent = err.message; }
    });
  });
}

export function renderVerify(root, go) {
  const isLocal = repo.kind === 'local';
  root.innerHTML = shell(`<h1>${t('auth.verify', 'Verify your email')}</h1>
  <p>${t('auth.verifytext', 'We sent a verification link to')} <strong>${esc(S.user ? S.user.email : '')}</strong>.</p>
  <div class="alert info small">${isLocal ? t('auth.simulated', 'This is a local simulation: no real email is sent. Click below to act as the link in that email.') : t('auth.checkinbox', 'Open your inbox (and spam folder), click the verification link, then press the button below.')}</div>
  <div id="msg" class="err" role="alert"></div>
  <button class="btn primary" id="v">${isLocal ? t('auth.openlink', 'Open verification link') : t('auth.verifiedbtn', 'I have verified my email')}</button>
  <button class="btn ghost" id="out">${t('nav.signout', 'Sign out')}</button>`);
  $('#v', root).onclick = async (e) => {
    await withBtnLoad(e.currentTarget, t('auth.checking', 'Checking…'), async () => {
      try { await repo.auth.verifyEmail(S.user.id); await loadSession(); toast(t('auth.verified', 'Email verified')); go(S.company ? '#/home' : '#/onboarding'); }
      catch (err) { $('#msg', root).textContent = err.message; }
    });
  };
  $('#out', root).onclick = async () => { stopSessionGuard(); clearSessionTimestamp(); await repo.auth.signOut(); await loadSession(); go('#/login'); };
}

export function renderForgot(root, go) {
  root.innerHTML = shell(`<h1>${t('auth.reset', 'Reset password')}</h1>
  <form id="f" class="stack">${field('email', t('auth.email', 'Email'), '', 'email', 'required')}<div id="msg" role="status" class="small"></div><button class="btn primary" type="submit">${t('auth.sendlink', 'Send reset link')}</button></form>
  <p class="small"><a href="#/login">${t('auth.back', 'Back to sign in')}</a></p>`);
  $('#f', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('button[type="submit"]', root);
    await withBtnLoad(btn, t('auth.sending', 'Sending…'), async () => {
      try {
        const r = await repo.auth.sendPasswordReset($('#email', root).value);
        $('#msg', root).innerHTML = r.token ? `<div class="alert info">${t('auth.simulated2', 'Simulated email sent. Choose a new password:')}</div><div class="field"><label for="np">${t('auth.newpw', 'New password')}</label><input id="np" type="password" minlength="8"></div><button type="button" class="btn" id="setpw">${t('common.save', 'Save')}</button>` : `<div class="alert ok">${t('auth.ifexists', 'If that email exists, a reset link has been sent. Please check your inbox.')}</div>`;
        const b = $('#setpw', root); if (b) b.onclick = async () => { try { await repo.auth.resetPassword(r.token, $('#np', root).value); toast(t('auth.pwset', 'Password updated')); go('#/login'); } catch (er) { toast(er.message, 'bad'); } };
      } catch (err) { $('#msg', root).innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
    });
  });
}

export function renderOnboarding(root, go) {
  if (S.user.role === 'accountant') {
    root.innerHTML = shell(`<h1>${t('ob.join.title', 'Join your company')}</h1>
      <p class="muted">${t('ob.join.desc', 'Ask your MSME Owner for an 8-character team invite code from Team & Roles, and enter it below.')}</p>
      <form id="jf" class="stack" novalidate>
        ${field('jcode', t('ob.join.code', 'Team invite code'), '', 'text', 'maxlength="8" style="text-transform:uppercase" autocomplete="off" required')}
        <div id="msg" class="err" role="alert"></div>
        <button class="btn primary" type="submit">${t('ob.join.btn', 'Join company')}</button>
      </form>
      <div class="row between small"><a href="#/login" id="jout">${t('nav.signout', 'Sign out')}</a></div>`);
    $('#jout', root).onclick = async (e) => { e.preventDefault(); stopSessionGuard(); clearSessionTimestamp(); await repo.auth.signOut(); await loadSession(); go('#/login'); };
    $('#jf', root).addEventListener('submit', (e) => {
      e.preventDefault();
      withBtnLoad(e.submitter || $('button.primary', root), t('common.linking', 'Linking…'), async () => {
        try {
          await repo.invites.redeemTeam(S.user, $('#jcode', root).value);
          await loadSession();
          toast(t('ob.join.ok', 'Joined company'));
          go('#/home');
        } catch (err) { $('#msg', root).textContent = err.message; }
      });
    });
    return;
  }
  const isBuyer = S.user.role === 'buyer'; let step = 0; const v = { fyStart: 2025, outputUnit: 'units', state: 'Maharashtra', discom: 'MSEDCL', sector: 'auto_parts' };
  const steps = isBuyer ? ['Company'] : ['Company', 'Operations', 'Reporting'];
  const draw = () => {
    const stepper = `<ol class="stepper" aria-label="Progress">${steps.map((s, i) => `<li class="${i === step ? 'on' : i < step ? 'done' : ''}" ${i === step ? 'aria-current="step"' : ''}>${i + 1}. ${esc(s)}</li>`).join('')}</ol>`;
    let body = '';
    if (step === 0) body = `<div class="form-grid">${field('name', t('ob.company', 'Company name'), '', 'text', `required value="${esc(v.name || '')}"`)}
      ${isBuyer ? '' : field('gstin', 'GSTIN', `<span class="hint">${t('ob.gstinhint', 'Format check only, e.g. 27AAKCS4821M1ZQ')}</span><span class="err" id="gerr"></span>`, 'text', `maxlength="15" style="text-transform:uppercase" value="${esc(v.gstin || '')}"`)}
      <div class="field"><label for="state">${t('ob.state', 'State')}</label><select id="state">${STATES.map((s) => `<option ${s === v.state ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      ${isBuyer ? '' : `<div class="field"><label for="discom">${t('ob.discom', 'Electricity company (DISCOM)')}</label><select id="discom">${DISCOMS.map((s) => `<option ${s === v.discom ? 'selected' : ''}>${s}</option>`).join('')}</select></div>`}
      <div class="field"><label for="sector">${t('ob.sector', 'Industry sector')}</label><select id="sector">${Object.entries(SECTORS).map(([k, n]) => `<option value="${k}" ${k === v.sector ? 'selected' : ''}>${n}</option>`).join('')}</select></div></div>`;
    if (step === 1) body = `<div class="form-grid">${field('cluster', t('ob.cluster', 'Industrial cluster'), '<span class="hint">e.g. Pune/Nashik auto-components</span>', 'text', `value="${esc(v.cluster || '')}" list="cl"`)}<datalist id="cl"><option>Pune auto-components (Chakan/Bhosari)</option><option>Nashik auto-components</option><option>Tirupur textiles</option><option>Ahmedabad chemicals</option></datalist>
      ${field('revenue', t('ob.revenue', 'Annual revenue (₹)'), '', 'number', `min="0" inputmode="numeric" value="${v.revenue || ''}"`)}${field('output', t('ob.output', 'Annual production output'), '', 'number', `min="0" value="${v.output || ''}"`)}${field('outputUnit', t('ob.unit', 'Output unit'), '<span class="hint">tonnes, pieces, metres…</span>', 'text', `value="${esc(v.outputUnit)}"`)}</div>`;
    if (step === 2) body = `<div class="form-grid"><div class="field"><label for="fy">${t('ob.fy', 'Reporting period (Indian FY, Apr–Mar)')}</label><select id="fy">${[2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027].map((y) => `<option value="${y}" ${y === v.fyStart ? 'selected' : ''}>FY ${y}-${String(y + 1).slice(2)}</option>`).join('')}</select></div></div>`;
    root.innerHTML = shell(`<h1>${t('ob.title', 'Set up your company')}</h1>${stepper}<form id="f" class="stack" novalidate>${body}<div id="msg" class="err" role="alert"></div><div class="btn-row">${step > 0 ? `<button type="button" class="btn" id="bk">${t('common.back', 'Back')}</button>` : ''}<button class="btn primary">${step === steps.length - 1 ? t('ob.finish', 'Finish') : t('common.next', 'Next')}</button></div></form>`);
    $('#bk', root) && ($('#bk', root).onclick = () => { collect(); step--; draw(); });
    $('#f', root).addEventListener('submit', async (e) => {
      e.preventDefault(); collect(); const m = $('#msg', root);
      if (step === 0) { if (!v.name) return (m.textContent = t('ob.needname', 'Enter the company name.')); if (!isBuyer && v.gstin && !GSTIN_RE.test(v.gstin)) return (m.textContent = t('ob.badgstin', 'GSTIN format looks wrong (15 characters).')); }
      if (step < steps.length - 1) { step++; return draw(); }
      const btn = e.submitter || $('button.primary', root);
      await withBtnLoad(btn, t('auth.saving', 'Setting up…'), async () => {
        try {
          const c = await repo.companies.save({ ...v, type: isBuyer ? 'buyer' : 'supplier', revenue: Number(v.revenue) || 0, output: Number(v.output) || 0, onboarded: true, members: [{ uid: S.user.id, role: S.user.role, email: S.user.email, name: S.user.name }] });
          await repo.auth.updateProfile(S.user.id, { companyId: c.id });
          await loadSession();
          go('#/home');
        } catch (err) { m.textContent = err.message || t('common.error', 'Something went wrong.'); }
      });
    });
  };
  const collect = () => { for (const k of ['name', 'gstin', 'state', 'discom', 'sector', 'cluster', 'revenue', 'output', 'outputUnit']) { const el = $('#' + k, root); if (el) v[k] = k === 'gstin' ? el.value.toUpperCase().trim() : el.value; } const fy = $('#fy', root); if (fy) v.fyStart = Number(fy.value); };
  draw();
}

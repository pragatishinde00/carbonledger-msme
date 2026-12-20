// App shell: hash router, role-aware navigation, theme + language.
import { ready, repo } from '../data/repository.js?v=20261220b';
import { $, esc, icon, logoMark, loader, toast, confirmDialog } from './dom.js?v=20261220b';
import { initLang, setLang, t, LANGS, getLang } from './i18n.js?v=20261220b';
import { S, loadSession, setFy } from './service.js?v=20261220b';
import { renderLogin, renderRegister, renderVerify, renderForgot, renderOnboarding } from './auth.js?v=20261220b';
import { startSessionGuard, stopSessionGuard, clearSessionTimestamp } from './sessionGuard.js?v=20261220b';

const root = $('#app');
const NAV = {
  supplier: [['home', 'home', 'Home'], ['upload', 'upload', 'Upload & Review'], ['records', 'list', 'Records'], ['dashboard', 'chart', 'Emissions Dashboard'], ['simulator', 'bolt', 'Savings Simulator'], ['upgrades', 'check', 'Upgrade Checklist'], ['passport', 'passport', 'Buyer Passport'], ['team', 'users', 'Team & Roles'], ['settings', 'gear', 'Company Settings'], ['help', 'help', 'Help & FAQ']],
  buyer: [['buyer', 'users', 'My Suppliers'], ['settings', 'gear', 'Company Settings'], ['help', 'help', 'Help & FAQ']],
  admin: [['admin', 'gear', 'Admin Panel'], ['help', 'help', 'Help & FAQ']],
};
const PAGES = { home: 'home', upload: 'upload', records: 'records', dashboard: 'dashboard', simulator: 'simulator', upgrades: 'upgrades', passport: 'passport', buyer: 'buyer', team: 'team', settings: 'settings', admin: 'admin', help: 'help' };
const AUTH = { login: renderLogin, register: renderRegister, forgot: renderForgot, verify: renderVerify, onboarding: renderOnboarding };

export const go = (h) => { if (location.hash === h) route(); else location.hash = h; };

function applyTheme() {
  document.documentElement.dataset.theme = 'light';
  try { localStorage.removeItem('cl_theme'); } catch {}
}
export const themeMode = () => 'light';

async function handleSessionExpire() {
  await repo.auth.signOut().catch(() => {});
  S.user = null;
  S.company = null;
  S.fy = null;
  S.factors = null;
  go('#/login');
}

function syncGuard() {
  if (S.user) {
    startSessionGuard({
      onExpire: handleSessionExpire,
      onWarn: () => toast(t('auth.idlewarn', 'You will be signed out in 1 minute due to inactivity.'), 'warn'),
    });
  } else {
    stopSessionGuard();
  }
}

let renderToken = 0;
async function route() {
  const token = ++renderToken;
  const name = (location.hash.replace(/^#\/?/, '').split(/[?/]/)[0]) || '';
  await loadSession();
  syncGuard();
  const u = S.user;
  if (AUTH[name] && !(name === 'verify' && u) && !(name === 'onboarding' && u)) { if (u && (name === 'login' || name === 'register')) return go('#/home'); document.title = 'CarbonLedger'; return AUTH[name](root, go); }
  if (!u) return go('#/login');
  if (!u.verified) return renderVerify(root, go);
  // Admins promoted in Firestore Console go straight to Admin Panel (no supplier onboarding wall).
  if (u.role === 'admin' && (!S.company || !S.company.onboarded)) {
    S.company = { id: 'admin', name: 'CarbonLedger Admin', type: 'admin', onboarded: true };
  }
  if (!S.company || !S.company.onboarded) return renderOnboarding(root, go);
  const type = u.role === 'buyer' ? 'buyer' : u.role === 'admin' ? 'admin' : 'supplier';
  const items = NAV[type]; const page = PAGES[name] && items.some((i) => i[0] === name) ? name : items[0][0];
  if (page !== name) { history.replaceState(null, '', '#/' + page); }
  drawShell(items, page);
  const main = $('#view');
  main.innerHTML = loader(t('common.loading', 'Loading…'));
  try {
    const mod = await import(`./pages/${page}.js?v=20261220b`);
    if (token !== renderToken) return;
    main.innerHTML = '';
    await mod.render(main, { go, S, rerender: route });
    main.focus({ preventScroll: true });
  } catch (e) { console.error(e); main.innerHTML = `<div class="alert bad" role="alert">${esc(t('common.error', 'Something went wrong.'))} ${esc(e.message)}</div>`; }
}

function drawShell(items, page) {
  const label = (k, en) => t('nav.' + k, en);
  const title = label(page, items.find((i) => i[0] === page)[2]);
  document.title = `${title} · CarbonLedger`;
  if (!$('.shell')) {
    root.innerHTML = `<a class="skip" href="#view">${t('common.skip', 'Skip to content')}</a><div class="shell"><nav class="nav" id="nav" aria-label="Main"></nav><div><div class="main"><header class="topbar" id="topbar"></header><main id="view" class="page" tabindex="-1"></main></div></div></div>`;
  }
  $('#nav').innerHTML = `<a class="brand" href="#/home">${logoMark()}<span>CarbonLedger</span></a>${items.map(([k, ic, en]) => `<a class="item" href="#/${k}" ${k === page ? 'aria-current="page"' : ''}>${icon(ic, 20)}<span>${esc(label(k, en))}</span></a>`).join('')}<div class="spacer"></div><div class="small" style="opacity:.8;padding:.5rem">${esc(S.user.name)}<br>${esc(t('role.' + S.user.role, S.user.role))}</div><a class="item" href="#/login" id="signout">${icon('out', 20)}<span>${t('nav.signout', 'Sign out')}</span></a>`;
  const showFy = S.user.role !== 'buyer' && S.user.role !== 'admin';
  $('#topbar').innerHTML = `<div class="row"><button class="btn menu-btn" id="menu" aria-label="${t('nav.menu', 'Menu')}" aria-expanded="false" aria-controls="nav">${icon('menu')}</button><div><h1 style="margin:0">${esc(title)}</h1><div class="muted small">${esc(S.company.name)}</div></div></div>
  <div class="tools">${showFy ? `<label class="sr-only" for="fysel">${t('common.fy', 'Financial year')}</label><select id="fysel">${[2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027].map((y) => `<option value="${y}" ${y === S.fy ? 'selected' : ''}>FY ${y}-${String(y + 1).slice(2)}</option>`).join('')}</select>` : ''}
  <label class="sr-only" for="lang">${t('common.language', 'Language')}</label><select id="lang">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${k === getLang() ? 'selected' : ''}>${n}</option>`).join('')}</select></div>`;
  const nav = $('#nav'); const closeNav = () => { nav.classList.remove('open'); $('.scrim')?.remove(); $('#menu')?.setAttribute('aria-expanded', 'false'); };
  $('#menu').onclick = () => { const o = nav.classList.toggle('open'); $('#menu').setAttribute('aria-expanded', String(o)); if (o) { const s = document.createElement('div'); s.className = 'scrim'; s.onclick = closeNav; document.body.append(s); } else closeNav(); };
  nav.addEventListener('click', (e) => { if (e.target.closest('a.item')) closeNav(); });
  $('#signout').onclick = async (e) => { e.preventDefault(); root.innerHTML = `<div class="app-loader" role="status">${logoMark()}<span class="spinner lg" aria-hidden="true"></span><span class="muted small" style="font-weight:600">${t('common.signingout', 'Signing out…')}</span></div>`; stopSessionGuard(); clearSessionTimestamp(); await repo.auth.signOut(); S.user = null; S.company = null; S.fy = null; go('#/login'); };
  $('#lang').onchange = async (e) => { await setLang(e.target.value); route(); };
  const fy = $('#fysel'); if (fy) fy.onchange = () => { setFy(fy.value); route(); };
}

applyTheme();
(async () => { await ready; await initLang(); window.addEventListener('hashchange', route); await route(); document.documentElement.dataset.ready = '1'; })();

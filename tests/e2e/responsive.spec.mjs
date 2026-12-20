import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { quickLogin } from './helpers.mjs';

// Seeded RNG so a failing case can be replayed: SEED=123 npx playwright test responsive
const SEED = Number(process.env.SEED || Date.now() % 100000);
const CASES = Number(process.env.CASES || 4);
let s = SEED >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const SHOTS = new URL('../../docs/screens/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'); mkdirSync(SHOTS, { recursive: true });

const PAGES = [['landing', '/index.html'], ['verify', '/verify.html?backend=local'], ['login', '/app/?backend=local#/login'], ['home', '/app/?backend=local#/home'], ['upload', '/app/?backend=local#/upload'], ['records', '/app/?backend=local#/records'], ['dashboard', '/app/?backend=local#/dashboard'], ['simulator', '/app/?backend=local#/simulator'], ['upgrades', '/app/?backend=local#/upgrades'], ['passport', '/app/?backend=local#/passport'], ['team', '/app/?backend=local#/team'], ['settings', '/app/?backend=local#/settings'], ['help', '/app/?backend=local#/help'], ['buyer', '/app/?backend=local#/buyer'], ['admin', '/app/?backend=local#/admin']];

async function audit(page) {
  return page.evaluate(() => {
    const out = [], W = document.documentElement.clientWidth, de = document.scrollingElement;
    if (de.scrollWidth > W + 1) out.push(`page scrolls horizontally (${de.scrollWidth} > ${W})`);
    const skip = (el) => el.closest('.table-wrap, .preview, dialog, pre, .sr-only, .skip, .scrim, .nav:not(.open), .toasts, canvas');
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || skip(el)) continue;
      const r = el.getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
      const nav = el.closest('.nav'); if (nav && !nav.classList.contains('open') && innerWidth <= 992) continue;
      if (r.right > W + 1.5 || r.left < -1.5) out.push(`off-screen <${el.tagName.toLowerCase()} class="${el.className && el.className.baseVal === undefined ? el.className : ''}"> "${(el.innerText || '').slice(0, 30)}" [${Math.round(r.left)}..${Math.round(r.right)}]`);
      if ((cs.overflow === 'hidden' || cs.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 2 && el.innerText && !el.matches('.progress, .meter, .score-ring, .skeleton')) out.push(`clipped text <${el.tagName.toLowerCase()}> "${el.innerText.slice(0, 30)}" (${el.scrollWidth}>${el.clientWidth})`);
      if (el.matches('button, .btn, a.btn') && r.width < 24) out.push('tiny button');
    }
    // overlapping siblings among interactive controls
    const ctrls = [...document.querySelectorAll('button, .btn, input, select, a.item')].filter((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.display !== 'none' && r.width > 0 && !e.closest('dialog, .sr-only, .nav:not(.open), .table-wrap') && e.type !== 'checkbox' && e.type !== 'radio' && !e.classList.contains('sr-only'); });
    for (let i = 0; i < ctrls.length; i++) for (let j = i + 1; j < ctrls.length; j++) {
      const a = ctrls[i].getBoundingClientRect(), b = ctrls[j].getBoundingClientRect();
      if (ctrls[i].contains(ctrls[j]) || ctrls[j].contains(ctrls[i]) || ctrls[i].closest('label') === ctrls[j].closest('label') && ctrls[i].closest('label')) continue;
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 4 && oy > 4) out.push(`overlap: "${(ctrls[i].innerText || ctrls[i].id).slice(0, 20)}" and "${(ctrls[j].innerText || ctrls[j].id).slice(0, 20)}"`);
    }
    return out.slice(0, 8);
  });
}

test('responsive / zoom / theme / language sweep', async ({ page, browserName }) => {
  test.setTimeout(900000);
  console.log('SEED =', SEED);
  await quickLogin(page, 'owner'); await page.goto('/app/#/upload'); await page.getByRole('button', { name: /load sample data|सैंपल डेटा लोड करें|सॅम्पल डेटा लोड करा/i }).click();
  await expect(page.locator('#sprog .alert.ok')).toBeVisible({ timeout: 90000 });
  const issues = []; let n = 0;
  for (const [name, url] of PAGES) {
    for (let c = 0; c < CASES; c++) {
      const w = Math.round(320 + Math.pow(rnd(), 1.6) * 3120), h = Math.round(560 + rnd() * 1000), zoom = pick([0.5, 0.75, 1, 1, 1.25, 1.5, 2]), theme = 'light', lang = pick(['en', 'en', 'hi', 'mr']), big = rnd() < 0.2;
      const eff = Math.max(240, Math.round(w / zoom));
      await page.setViewportSize({ width: eff, height: Math.round(h / zoom) });
      const asBuyer = name === 'buyer', asAdmin = name === 'admin';
      if (c === 0 && (asBuyer || asAdmin)) { await page.evaluate(() => localStorage.removeItem('cl_session')); await quickLogin(page, asBuyer ? 'buyer' : 'admin'); }
      await page.goto(url); await page.evaluate(([th, lg]) => { localStorage.setItem('cl_theme', th); localStorage.setItem('cl_lang', lg); }, [theme, lang]); await page.reload();
      await page.evaluate((b) => { document.documentElement.style.fontSize = b ? '125%' : ''; }, big);
      await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(700);
      if (name === 'dashboard' || name === 'simulator') await page.waitForTimeout(900);
      const r = await audit(page); n++;
      const tag = `${name} ${eff}x${Math.round(h / zoom)} zoom${zoom} ${theme} ${lang}${big ? ' bigfont' : ''}`;
      if (r.length) { issues.push({ tag, r }); await page.screenshot({ path: `${SHOTS}FAIL-${name}-${eff}.png`, fullPage: true }); }
      else if (c === 0) await page.screenshot({ path: `${SHOTS}${name}-${eff}-${theme}-${lang}.png`, fullPage: true });
    }
    if (name === 'passport') { /* back to owner for admin/buyer ordering handled above */ }
  }
  console.log(`audited ${n} cases`); for (const i of issues) console.log('ISSUE', i.tag, '\n   ', i.r.join('\n    '));
  expect(issues).toEqual([]);
});

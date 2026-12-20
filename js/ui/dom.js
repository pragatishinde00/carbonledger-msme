// Small DOM/UI helpers shared by all screens.
import { t } from './i18n.js?v=20261220b';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const ICONS = {
  upload: '<path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  chart: '<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  passport: '<path d="M6 3h12a1 1 0 011 1v16a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1zm3 6h6m-6 4h6m-6 4h3"/>',
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  users: '<path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2m18 0v-2a4 4 0 00-3-3.9M13 3.1a4 4 0 010 7.8M9 11a4 4 0 100-8 4 4 0 000 8z"/>',
  gear: '<path d="M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 00-.1-1.4l2-1.6-2-3.4-2.4 1a7 7 0 00-2.4-1.4L14.2 3h-4l-.4 2.8A7 7 0 007.4 7.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.8l-2 1.6 2 3.4 2.4-1a7 7 0 002.4 1.4l.4 2.8h4l.4-2.8a7 7 0 002.4-1.4l2.4 1 2-3.4-2-1.6c.1-.5.1-.9.1-1.4z"/>',
  help: '<path d="M9.1 9a3 3 0 115.8 1c-.7 1.2-2.4 1.6-2.9 3M12 17h.01M12 22a10 10 0 100-20 10 10 0 000 20z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.4 8.5-8 9-4.6-.5-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  factory: '<path d="M3 21V10l6 4V10l6 4V6h3l3 2v13zM7 17h2m4 0h2m4 0h.01"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  out: '<path d="M15 3h4a1 1 0 011 1v16a1 1 0 01-1 1h-4M10 17l5-5-5-5m5 5H3"/>',
  doc: '<path d="M14 3H7a1 1 0 00-1 1v16a1 1 0 001 1h10a1 1 0 001-1V8zm0 0v5h5"/>',
  leaf: '<path d="M5 19c0-9 6-15 15-15 0 9-6 15-15 15zm0 0c3-5 6-8 10-10"/>',
};
export const icon = (n, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[n] || ''}</svg>`;
export const logoMark = () => `<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true"><rect class="a" width="64" height="64" rx="16"/><path class="b" d="M14 46c0-17 11-28 31-30-1 18-11 30-29 30z"/><path d="M16 46c8-9 15-15 24-21" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M14 52h36" stroke="var(--teal-300)" stroke-width="3" stroke-linecap="round"/><path d="M40 38l4 4 8-9" stroke="var(--surface)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;

// ---- toasts & dialogs ----
export function toast(msg, kind = 'ok') {
  let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = msg; box.append(el);
  setTimeout(() => el.remove(), 4500);
}
export function confirmDialog({ title, body, ok = t('common.confirm', 'Confirm'), danger = false }) {
  return new Promise((res) => {
    const d = document.createElement('dialog'); d.setAttribute('aria-labelledby', 'dlg-t');
    d.innerHTML = `<h2 id="dlg-t">${esc(title)}</h2><p>${esc(body || '')}</p><div class="btn-row"><button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button><button class="btn" value="cancel">${esc(t('common.cancel', 'Cancel'))}</button></div>`;
    d.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { d.close(b.value); } });
    d.addEventListener('close', () => { res(d.returnValue === 'ok'); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
export function formDialog({ title, bodyHtml, ok = t('common.save', 'Save') }) {
  return new Promise((res) => {
    const d = document.createElement('dialog'); d.setAttribute('aria-labelledby', 'dlg-t');
    d.innerHTML = `<form method="dialog" class="stack"><h2 id="dlg-t">${esc(title)}</h2>${bodyHtml}<div class="btn-row"><button class="btn primary" value="ok">${esc(ok)}</button><button class="btn" value="cancel" formnovalidate>${esc(t('common.cancel', 'Cancel'))}</button></div></form>`;
    d.addEventListener('close', () => { if (d.returnValue === 'ok') { const o = {}; new FormData(d.querySelector('form')).forEach((v, k) => (o[k] = v)); res(o); } else res(null); d.remove(); });
    document.body.append(d); d.showModal();
  });
}
export const skeleton = (n = 3) => `<div class="stack" aria-busy="true">${Array.from({ length: n }, () => '<div class="skeleton" style="height:4rem"></div>').join('')}</div>`;
export const loader = (text = t('common.loading', 'Loading…')) => `<div class="page-loader" role="status" aria-live="polite" aria-busy="true"><span class="spinner lg" aria-hidden="true"></span><span>${esc(text)}</span></div>`;
export async function withBtnLoad(btn, label, fn) {
  if (!btn) return fn();
  const prev = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('loading');
  btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${esc(label)}</span>`;
  try { return await fn(); }
  finally { btn.disabled = false; btn.classList.remove('loading'); btn.innerHTML = prev; }
}
export const emptyState = (title, body, action = '') => `<div class="empty"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 50c0-20 12-34 36-36-1 22-12 36-33 36z"/><path d="M12 52c9-10 18-18 28-24"/></svg><h2>${esc(title)}</h2><p>${esc(body)}</p>${action}</div>`;

// ---- lazy vendor loader ----
const loaded = {};
export function loadScript(src) {
  return (loaded[src] ||= new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL('../../vendor/' + src, import.meta.url).href; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.append(s); }));
}
export async function loadChart() { await loadScript('chart.umd.min.js'); return window.Chart; }
export async function loadPdfLibs() { await loadScript('jspdf.umd.min.js'); await loadScript('jspdf.plugin.autotable.min.js'); return window.jspdf; }
export async function loadQr() { await loadScript('qrcode.js'); return window.qrcode; }
export async function loadZip() { await loadScript('jszip.min.js'); return window.JSZip; }
export async function loadCsvLibs() { await loadScript('papaparse.min.js'); await loadScript('xlsx.full.min.js'); return { Papa: window.Papa, XLSX: window.XLSX }; }

export async function sha256(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
export function download(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
export const fmtT = (kg, d = 2) => (kg / 1000).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });
export const fmtN = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
export function monthLabel(ym) { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' }); }

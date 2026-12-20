// Browser session guard: 15-minute inactivity auto-logout that persists across
// tab close, Chrome close, sleep, and full PC power off/reboot via localStorage.
import { IDLE_TIMEOUT_MS, IDLE_WARN_MS, parseTimestamp, isSessionExpired, remainingMs, shouldWarn } from '../core/session.js?v=20261220b';

export const LAST_ACTIVE_KEY = 'cl_last_active';
export const EXPIRED_FLAG_KEY = 'cl_session_expired';
export const LOGOUT_SYNC_KEY = 'cl_logout_sync';
const WRITE_THROTTLE_MS = 10_000;
const CHECK_INTERVAL_MS = 10_000;

let active = false;
let expiring = false;
let lastWrite = 0;
let warned = false;
let timer = null;
let interval = null;
let onExpireCb = null;
let onWarnCb = null;
let bound = false;

const safeGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const safeSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const safeDel = (k) => { try { localStorage.removeItem(k); } catch {} };

export function readLastActive() {
  return parseTimestamp(safeGet(LAST_ACTIVE_KEY));
}

export function isStoredSessionExpired(nowMs = Date.now()) {
  return isSessionExpired(readLastActive(), nowMs, IDLE_TIMEOUT_MS);
}

/** Start a fresh 15-minute window (call right after sign-in or registration). */
export function startSessionTimestamp(nowMs = Date.now()) {
  warned = false;
  lastWrite = nowMs;
  safeSet(LAST_ACTIVE_KEY, String(nowMs));
  safeDel(LOGOUT_SYNC_KEY);
  try { sessionStorage.removeItem(EXPIRED_FLAG_KEY); } catch {}
}

/** Clear session timestamp on manual sign-out. */
export function clearSessionTimestamp() {
  warned = false;
  lastWrite = 0;
  safeDel(LAST_ACTIVE_KEY);
}

/** Mark that the user was signed out due to 15-minute inactivity (shown once on login). */
export function markExpiredNotice() {
  try { sessionStorage.setItem(EXPIRED_FLAG_KEY, '1'); } catch {}
  safeSet(LOGOUT_SYNC_KEY, String(Date.now()));
}

/** Consume and clear the expiry notice flag on the login screen. */
export function takeExpiredNotice() {
  try {
    const had = sessionStorage.getItem(EXPIRED_FLAG_KEY) === '1';
    sessionStorage.removeItem(EXPIRED_FLAG_KEY);
    return had;
  } catch { return false; }
}

/** Update last-active timestamp on user interaction (throttled for performance). */
export function touchActivity(force = false) {
  if (!active || expiring) return;
  const now = Date.now();
  // Throttle high-frequency events (mousemove/scroll) unless forced.
  if (!force && !warned && now - lastWrite < 1000) return;
  const last = readLastActive();
  // Always check expiry FIRST so a stale tab waking up after >15 min cannot revive itself!
  if (isSessionExpired(last, now, IDLE_TIMEOUT_MS)) {
    triggerExpire();
    return;
  }
  if (force || warned || last === null || now - last >= WRITE_THROTTLE_MS) {
    lastWrite = now;
    warned = false;
    safeSet(LAST_ACTIVE_KEY, String(now));
    scheduleTimer();
  }
}

function scheduleTimer() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!active || expiring) return;
  const last = readLastActive();
  const rem = remainingMs(last, Date.now(), IDLE_TIMEOUT_MS);
  if (rem <= 0) { triggerExpire(); return; }
  // Wake up right at warning threshold or expiry, whichever comes first.
  const next = !warned && rem > IDLE_WARN_MS ? rem - IDLE_WARN_MS : rem;
  timer = setTimeout(checkNow, Math.min(next + 100, IDLE_TIMEOUT_MS + 100));
}

async function triggerExpire() {
  if (expiring) return;
  expiring = true;
  stopSessionGuard();
  markExpiredNotice();      // broadcast BEFORE clearing timestamp so other tabs mirror expiry cleanly
  clearSessionTimestamp();
  try {
    if (onExpireCb) await onExpireCb();
  } finally {
    expiring = false;
  }
}

/** Immediately check elapsed real wall-clock time since last activity. */
export function checkNow() {
  if (!active || expiring) return false;
  const now = Date.now();
  const last = readLastActive();
  if (last === null) {
    startSessionTimestamp(now);
    scheduleTimer();
    return false;
  }
  if (isSessionExpired(last, now, IDLE_TIMEOUT_MS)) {
    triggerExpire();
    return true;
  }
  if (!warned && shouldWarn(last, now, IDLE_TIMEOUT_MS, IDLE_WARN_MS)) {
    warned = true;
    if (onWarnCb) onWarnCb();
  }
  scheduleTimer();
  return false;
}

const onActivity = () => touchActivity(false);
const onWake = () => { if (document.visibilityState !== 'hidden') checkNow(); };
const onStorage = (e) => {
  if (expiring) return;
  if (e.key === LOGOUT_SYNC_KEY && e.newValue) {
    // Another tab timed out -> mirror sign-out immediately without re-broadcasting.
    if (!active) return;
    stopSessionGuard();
    clearSessionTimestamp();
    try { sessionStorage.setItem(EXPIRED_FLAG_KEY, '1'); } catch {}
    if (onExpireCb) onExpireCb();
  } else if (active && e.key === LAST_ACTIVE_KEY && e.newValue) {
    // Activity in another tab -> reset warning & reschedule locally.
    warned = false;
    scheduleTimer();
  } else if (active && e.key === LAST_ACTIVE_KEY && e.newValue === null) {
    // Manual sign-out in another tab -> stop watching cleanly.
    stopSessionGuard();
  }
};

function bindListeners() {
  if (bound) return;
  bound = true;
  const opts = { passive: true, capture: true };
  for (const ev of ['pointerdown', 'keydown', 'touchstart', 'scroll', 'mousemove', 'wheel']) {
    window.addEventListener(ev, onActivity, opts);
  }
  window.addEventListener('focus', onWake, { passive: true });
  window.addEventListener('pageshow', onWake, { passive: true });
  document.addEventListener('visibilitychange', onWake, { passive: true });
  window.addEventListener('storage', onStorage);
}

/** Begin monitoring an authenticated session. */
export function startSessionGuard({ onExpire, onWarn }) {
  onExpireCb = onExpire;
  onWarnCb = onWarn;
  bindListeners();
  active = true;
  expiring = false;
  // First check real elapsed wall-clock time BEFORE touching timestamp.
  if (checkNow()) return false;
  if (interval) clearInterval(interval);
  interval = setInterval(checkNow, CHECK_INTERVAL_MS);
  return true;
}

/** Stop monitoring (called on sign-out or expiry). */
export function stopSessionGuard() {
  active = false;
  warned = false;
  if (timer) { clearTimeout(timer); timer = null; }
  if (interval) { clearInterval(interval); interval = null; }
}

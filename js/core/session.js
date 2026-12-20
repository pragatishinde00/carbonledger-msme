// Pure 15-minute inactivity session timeout logic (no DOM, no storage, no Firebase).
export const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
export const IDLE_WARN_MS = 60 * 1000;         // warn 1 minute before expiry
export const MAX_FUTURE_SKEW_MS = 60 * 1000;   // guard against tampered future clocks

/** Parse stored epoch ms. Returns null if missing, or NaN if present but corrupted. */
export function parseTimestamp(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** True when a session has been inactive for >= timeoutMs (or has invalid/future-skewed timestamp). */
export function isSessionExpired(lastActiveMs, nowMs, timeoutMs = IDLE_TIMEOUT_MS) {
  if (lastActiveMs === null) return false; // missing key is initialized once by the guard
  if (!Number.isFinite(lastActiveMs) || lastActiveMs <= 0) return true;
  if (lastActiveMs > nowMs + MAX_FUTURE_SKEW_MS) return true;
  return nowMs - lastActiveMs >= timeoutMs;
}

/** Milliseconds remaining until idle expiry (0 if already expired). */
export function remainingMs(lastActiveMs, nowMs, timeoutMs = IDLE_TIMEOUT_MS) {
  if (lastActiveMs === null) return timeoutMs;
  if (isSessionExpired(lastActiveMs, nowMs, timeoutMs)) return 0;
  return Math.max(0, timeoutMs - Math.max(0, nowMs - lastActiveMs));
}

/** True when session is still active but inside the final warning window. */
export function shouldWarn(lastActiveMs, nowMs, timeoutMs = IDLE_TIMEOUT_MS, warnMs = IDLE_WARN_MS) {
  const rem = remainingMs(lastActiveMs, nowMs, timeoutMs);
  return rem > 0 && rem <= warnMs;
}

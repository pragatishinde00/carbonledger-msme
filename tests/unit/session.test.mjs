import test from 'node:test';
import assert from 'node:assert/strict';
import { IDLE_TIMEOUT_MS, IDLE_WARN_MS, parseTimestamp, isSessionExpired, remainingMs, shouldWarn } from '../../js/core/session.js';

const NOW = 1_700_000_000_000;

test('constants match 15 minutes timeout and 1 minute warning', () => {
  assert.equal(IDLE_TIMEOUT_MS, 15 * 60 * 1000);
  assert.equal(IDLE_WARN_MS, 60 * 1000);
});

test('parseTimestamp handles missing, valid, and corrupted values', () => {
  assert.equal(parseTimestamp(null), null);
  assert.equal(parseTimestamp(undefined), null);
  assert.equal(parseTimestamp(''), null);
  assert.equal(parseTimestamp(String(NOW)), NOW);
  assert.ok(Number.isNaN(parseTimestamp('abc')));
  assert.ok(Number.isNaN(parseTimestamp('-5')));
  assert.ok(Number.isNaN(parseTimestamp('0')));
});

test('exact 15-minute boundary (Chrome off / idle tab / PC power off)', () => {
  // Missing key -> not expired (guard initializes once)
  assert.equal(isSessionExpired(null, NOW), false);
  // 10 min offline -> stays signed in
  assert.equal(isSessionExpired(NOW - 10 * 60 * 1000, NOW), false);
  // 14:59.999 offline -> stays signed in
  assert.equal(isSessionExpired(NOW - IDLE_TIMEOUT_MS + 1, NOW), false);
  // Exactly 15:00.000 -> expired
  assert.equal(isSessionExpired(NOW - IDLE_TIMEOUT_MS, NOW), true);
  // 16 min offline (or PC off overnight) -> expired
  assert.equal(isSessionExpired(NOW - 16 * 60 * 1000, NOW), true);
  assert.equal(isSessionExpired(NOW - 8 * 60 * 60 * 1000, NOW), true);
});

test('corrupted or far-future timestamps fail closed (expire immediately)', () => {
  assert.equal(isSessionExpired(NaN, NOW), true);
  assert.equal(isSessionExpired(0, NOW), true);
  assert.equal(isSessionExpired(-100, NOW), true);
  assert.equal(isSessionExpired(NOW + 2 * 60 * 1000, NOW), true);
  // Small clock jitter (10s) stays safe
  assert.equal(isSessionExpired(NOW + 10 * 1000, NOW), false);
});

test('remainingMs and warning window', () => {
  assert.equal(remainingMs(NOW - 10 * 60 * 1000, NOW), 5 * 60 * 1000);
  assert.equal(remainingMs(NOW - 15 * 60 * 1000, NOW), 0);
  assert.equal(remainingMs(NOW - 20 * 60 * 1000, NOW), 0);
  assert.equal(shouldWarn(NOW - 13 * 60 * 1000, NOW), false);
  assert.equal(shouldWarn(NOW - 14 * 60 * 1000, NOW), true);
  assert.equal(shouldWarn(NOW - 14 * 60 * 1000 - 30_000, NOW), true);
  assert.equal(shouldWarn(NOW - 15 * 60 * 1000, NOW), false);
});

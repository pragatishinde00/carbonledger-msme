// The ONE data-access interface. UI and engine only ever import `repo` from here.
// Phase 2: switch BACKEND to 'firebase' once js/firebase-config.js has real project values.
// Offline demo mode remains available with ?backend=local.
import { LocalAdapter } from './localAdapter.js?v=20261220b';
import { FirebaseAdapter } from './firebaseAdapter.js?v=20261220b';
import { isFirebaseConfigured } from '../firebase-config.js?v=20261220b';
import { seedLocal } from './seed.js?v=20261220b';

export const CONFIG = { BACKEND: isFirebaseConfigured() ? 'firebase' : 'local' }; // 'local' | 'firebase'

const override = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('backend') : null;
if (override === 'local' || override === 'firebase') sessionStorage.setItem('cl_backend', override);
const activeBackend = override === 'local' || override === 'firebase' ? override : (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('cl_backend')) || CONFIG.BACKEND;

let adapter;
if (activeBackend === 'firebase') adapter = new FirebaseAdapter();
else adapter = new LocalAdapter();

export { randomPassportId } from './localAdapter.js?v=20261220b';
export const repo = adapter;
export const ready = adapter.init(activeBackend === 'local' ? seedLocal : undefined);
export const isDev = () => activeBackend === 'local' && (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || new URLSearchParams(location.search).has('dev'));

/** Shared loader for emission factor data (static defaults + admin-added versions in the repo). */
export async function loadFactorSets() {
  await ready;
  const list = await repo.factors.list();
  const def = (await repo.factors.getDefaultId()) || (list[0] && list[0].id);
  return { list, defaultId: def, get: (id) => list.find((f) => f.id === id) || list.find((f) => f.id === def) };
}
export async function loadAssumptions() {
  const stored = localStorage.getItem('cl_assumptions');
  if (stored) return JSON.parse(stored);
  return (await fetch(new URL('./assumptions.json', import.meta.url))).json();
}
export const saveAssumptions = (a) => localStorage.setItem('cl_assumptions', JSON.stringify(a));

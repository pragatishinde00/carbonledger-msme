// Glue between repository data and the pure engine. Screens call this; it never touches storage directly.
import { repo, loadFactorSets, loadAssumptions } from '../data/repository.js?v=20261220b';
import { computeFootprint } from '../core/emissions.js?v=20261220b';
import { buildContext, rankAll, evaluateSet } from '../core/upgrades.js?v=20261220b';
import { loanScore } from '../core/loanScore.js?v=20261220b';
import { fyOfDate } from '../core/units.js?v=20261220b';
import { isStoredSessionExpired, readLastActive, startSessionTimestamp, clearSessionTimestamp, markExpiredNotice, stopSessionGuard } from './sessionGuard.js?v=20261220b';

export const S = { user: null, company: null, fy: null, factors: null, assumptions: null };

export async function loadSession() {
  S.user = await repo.auth.current();
  if (S.user) {
    // Check 15-min wall-clock inactivity BEFORE fetching company/factors (saves Firestore reads too!)
    if (isStoredSessionExpired()) {
      stopSessionGuard();
      markExpiredNotice();
      clearSessionTimestamp();
      await repo.auth.signOut().catch(() => {});
      S.user = null;
      S.company = null;
      S.factors = null;
      return S;
    }
    if (readLastActive() === null) startSessionTimestamp();
  }
  S.company = null;
  if (S.user && S.user.verified) {
    if (S.user.companyId) {
      try { S.company = await repo.companies.get(S.user.companyId); }
      catch (e) { console.warn('Could not load linked company:', e && e.message ? e.message : e); }
    }
    if (S.company && S.user.role !== 'admin') {
      const m = (S.company.members || []).find((x) => x.uid === S.user.id);
      if (m && m.role) S.user = { ...S.user, role: m.role };
      else if (S.company.type === 'supplier' || S.company.type === 'buyer') {
        // User was removed from the company -> clear stale company link cleanly
        S.company = null;
      }
    }
    // Recovery fallback: if users/{uid}.companyId was missing/stale after logout, look up membership directly.
    if (!S.company && S.user.role !== 'admin' && repo.companies.forUser) {
      try {
        const found = await repo.companies.forUser(S.user.id);
        if (found) {
          S.company = found;
          const m = (found.members || []).find((x) => x.uid === S.user.id);
          if (m && m.role) S.user = { ...S.user, role: m.role };
          if (S.user.companyId !== found.id) {
            S.user = { ...S.user, companyId: found.id };
            repo.auth.updateProfile(S.user.id, { companyId: found.id }).catch(() => {});
          }
        }
      } catch (e) { console.warn('Company lookup fallback failed:', e && e.message ? e.message : e); }
    }
  }
  if (S.user) {
    S.factors = await loadFactorSets();
    S.assumptions = await loadAssumptions();
    if (S.company && S.fy == null) S.fy = Number(localStorage.getItem('cl_fy')) || S.company.fyStart || fyOfDate(new Date().toISOString().slice(0, 10)) - 1;
  }
  return S;
}
export function setFy(fy) { S.fy = Number(fy); localStorage.setItem('cl_fy', String(fy)); }

export async function loadData(companyId = S.company.id) {
  const [electricity, fuel, purchases, documents] = await Promise.all([
    repo.records.list(companyId, 'electricity'), repo.records.list(companyId, 'fuel'), repo.records.list(companyId, 'purchase'), repo.documents.list(companyId)]);
  return { electricity, fuel, purchases, documents };
}
export async function footprintFor(company = S.company, fy = S.fy, factorId) {
  const data = await loadData(company.id);
  const factorSet = S.factors.get(factorId || S.factors.defaultId);
  const withDoc = (r) => { const d = data.documents.find((x) => x.id === r.docId); return d ? { ...r, docName: d.name, hash: d.sha256 } : r; };
  const fp = computeFootprint({ fy, factorSet, electricity: data.electricity.map(withDoc), fuel: data.fuel.map(withDoc), purchases: data.purchases.map(withDoc), revenue: company.revenue, output: company.output });
  return { fp, data, factorSet };
}
export function upgradeContext(fp, data, company = S.company, overrides = {}) {
  const gf = fp ? S.factors.get(fp.factorVersion).factors.grid_in.value : 0.675;
  const ff = {}; for (const k of Object.keys(S.factors.get(S.factors.defaultId).factors)) if (k.startsWith('fuel_')) ff[k.slice(5)] = S.factors.get(S.factors.defaultId).factors[k].value;
  const inFy = (r) => r.periodStart && fyOfDate(r.periodStart) === S.fy;
  const elec = data.electricity.filter(inFy).sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  const fuel = data.fuel.filter((f) => fyOfDate(f.date) === S.fy);
  return buildContext({ elec, fuel, company, assumptions: S.assumptions, gridFactor: gf, fuelFactors: ff, overrides });
}
export function readiness(fp, data, ctx, best) {
  const recs = [...data.electricity, ...data.fuel, ...data.purchases];
  const verified = recs.length ? recs.filter((r) => r.docId && !r.manual).length / recs.length : 0;
  return loanScore({ completeness: fp.completeness, monthsHistory: fp.monthsWithElectricity, verifiedShare: verified, annualSaving: best ? best.saveInr : 0, annualElecCost: ctx.annualCost, paybackMonths: best ? best.paybackMonths : Infinity });
}
export { rankAll, evaluateSet, repo };
export const isOwner = () => Boolean(S.user && (S.user.role === 'owner' || S.user.role === 'admin'));
export const canEdit = () => Boolean(S.user && ['owner', 'accountant', 'admin'].includes(S.user.role));

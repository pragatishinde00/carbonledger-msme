// Green-Loan Readiness Score (indicative self-assessment, not a credit rating).
// 100 = 30 data completeness + 20 months of history + 20 verified-document share + 15 projected savings + 15 payback quality
export function loanScore({ completeness = 0, monthsHistory = 0, verifiedShare = 0, annualSaving = 0, annualElecCost = 0, paybackMonths = Infinity }) {
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const comp = 30 * clamp(completeness / 100);
  const hist = 20 * clamp(monthsHistory / 12);
  const ver = 20 * clamp(verifiedShare);
  const sav = 15 * clamp(annualElecCost > 0 ? annualSaving / (0.25 * annualElecCost) : 0);
  const pay = Number.isFinite(paybackMonths) ? 15 * clamp(1 - (paybackMonths - 24) / 60) : 0;
  const parts = { completeness: comp, history: hist, verified: ver, savings: sav, payback: pay };
  const score = Math.round(comp + hist + ver + sav + pay);
  return { score, parts, band: score >= 75 ? 'Strong' : score >= 50 ? 'Moderate' : 'Needs work' };
}

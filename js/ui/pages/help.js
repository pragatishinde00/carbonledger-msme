import { t } from '../i18n.js?v=20261220b';
export async function render(root) {
  const Q = [
    ['What are Scope 1, 2 and 3?', 'Scope 1 is fuel you burn yourself (diesel in a generator, gas in a furnace). Scope 2 is the electricity you buy from the grid. Scope 3 is everything else in your value chain — here, the materials you buy (steel, plastics, packaging…).'],
    ['kWh or kVAh — which one is used for carbon?', 'Only kWh (active energy). Many Indian bills charge by kVAh, but kVAh includes reactive power that does no useful work. CarbonLedger never uses kVAh for carbon. If a bill shows only kVAh, we ask for the kWh reading. If the power factor is printed, we can derive kWh = kVAh × PF and mark it "derived".'],
    ['What is power factor (PF) and why does it cost money?', 'PF shows how efficiently your machines use power. Below 0.95 many DISCOMs add a penalty. A capacitor bank (APFC) usually fixes it and pays back in months.'],
    ['Where do the emission factors come from?', 'Grid: CEA CO₂ Baseline Database (v22.0, 0.675 kgCO₂e/kWh). Fuels: IPCC 2006. Materials: openly published UK DESNZ / ICE / EPA-style values. Each report shows the factor version it used.'],
    ['Is my data uploaded anywhere?', 'No. Files are read in your browser and never uploaded. We keep only extracted numbers, file names and SHA-256 fingerprints.'],
    ['What is the Buyer Passport?', 'A self-declared, evidence-linked disclosure aligned to BRSR Core value-chain reporting fields. It is not a government certificate or third-party verification. Your buyer can check your original files against the fingerprints on the verify page.'],
    ['What is the Green-Loan Readiness Score?', 'An indicative self-assessment (0–100) from data completeness, months of history, verified-document share, projected savings and payback. It is not a credit rating.'],
  ];
  root.innerHTML = `<div class="stack" style="max-width:52rem"><p class="muted">${t('help.intro', 'Plain-language answers for factory owners and accountants.')}</p>${Q.map(([q, a], i) => `<details><summary>${t('faq.q' + i, q)}</summary><p>${t('faq.a' + i, a)}</p></details>`).join('')}</div>`;
}

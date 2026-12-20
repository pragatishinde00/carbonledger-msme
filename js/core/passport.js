// Pure passport payload builder + canonical hashing helpers. No DOM.
export const PASSPORT_STATEMENT = 'Self-declared, evidence-linked value-chain carbon disclosure aligned to BRSR Core value-chain reporting fields. This is NOT a government certification and has NOT been verified by a third party.';

export function buildPassportPayload({ id, company, fy, fp, factorSet, documents, editLog, plan, generatedAt }) {
  const used = new Set(['grid_in']);
  for (const i of fp.items) used.add(i.factorKey);
  const factors = [...used].filter((k) => factorSet.factors[k]).map((k) => ({ key: k, ...factorSet.factors[k] }));
  const byField = {}; for (const e of editLog) byField[e.field] = (byField[e.field] || 0) + 1;
  return {
    schema: 'carbonledger.passport/1.0', id, generatedAt,
    statement: PASSPORT_STATEMENT,
    company: { name: company.name, gstin: company.gstin || null, state: company.state || null, sector: company.sector || null, cluster: company.cluster || null },
    period: { fy, label: `FY ${fy}-${String(fy + 1).slice(2)}`, start: `${fy}-04-01`, end: `${fy + 1}-03-31` },
    emissions: { scope1_tCO2e: r3(fp.scope1Kg / 1000), scope2_tCO2e: r3(fp.scope2Kg / 1000), scope3_tCO2e: r3(fp.scope3Kg / 1000), total_tCO2e: r3(fp.totalKg / 1000) },
    method: { scope1: 'Fuel quantity x fuel emission factor (IPCC 2006)', scope2: 'Active kWh (never kVAh) x grid factor (location-based)', scope3: 'Category 1 purchased goods: activity x material factor, else spend x spend factor' },
    intensity: { tCO2e_per_INR_lakh: fp.intensityPerLakh == null ? null : r3(fp.intensityPerLakh), kgCO2e_per_unit_output: fp.intensityPerUnit == null ? null : r3(fp.intensityPerUnit), revenue_INR: company.revenue || null, output: company.output || null, output_unit: company.outputUnit || null },
    factorVersion: factorSet.id, factors,
    dataQuality: { score: fp.dataQuality.score, measured_kg: Math.round(fp.dataQuality.measuredKg), estimated_kg: Math.round(fp.dataQuality.estimatedKg), spend_based_kg: Math.round(fp.dataQuality.spendKg), completeness_pct: fp.completeness, months_with_electricity: fp.monthsWithElectricity },
    flags: fp.flags.map((f) => f.type).filter((v, i, a) => a.indexOf(v) === i),
    documents: documents.map((d) => ({ name: d.name, kind: d.kind, size: d.size, sha256: d.sha256, sample: !!d.sample })),
    editLogSummary: { totalEdits: editLog.length, byField },
    reductionPlan: plan.map((u) => ({ name: u.name, status: u.status, capex_INR: u.capex, expected_saving_INR_per_year: u.expectedSaveInr, expected_tCO2e_per_year: u.expectedSaveT })),
  };
}
const r3 = (n) => Math.round(n * 1000) / 1000;

/** Canonical JSON (sorted keys) for stable hashing. */
export function canonical(o) {
  if (Array.isArray(o)) return '[' + o.map(canonical).join(',') + ']';
  if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
  return JSON.stringify(o);
}
export async function payloadHash(payload, digestHex) { const { integrity, ...rest } = payload; return digestHex(new TextEncoder().encode(canonical(rest))); }

/** Compare file hashes against a passport's document list. */
export function matchDocuments(passportDocs, fileHashes) {
  const set = new Map(fileHashes.map((f) => [f.sha256, f.name]));
  const results = passportDocs.map((d) => ({ name: d.name, sha256: d.sha256, match: set.has(d.sha256), matchedFile: set.get(d.sha256) || null }));
  const known = new Set(passportDocs.map((d) => d.sha256));
  const unknown = fileHashes.filter((f) => !known.has(f.sha256));
  return { results, unknown };
}

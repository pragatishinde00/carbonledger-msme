// First-run seed for the local data layer: accounts for every role, factor sets, HSN map, benchmarks.
export const ACCOUNTS = [
  { email: 'rajesh.kulkarni@sahyadriprecision.in', name: 'Rajesh Kulkarni', role: 'owner', password: 'Sahyadri@2026' },
  { email: 'meera.deshpande@sahyadriprecision.in', name: 'Meera Deshpande', role: 'accountant', password: 'Meera@Books2026' },
  { email: 'arvind.menon@vistaraautomotive.com', name: 'Arvind Menon', role: 'buyer', password: 'Vistara@Buyer26' },
  { email: 'sanjay.iyer@carbonledger.app', name: 'Sanjay Iyer', role: 'admin', password: 'Ledger@Admin26' },
];

export const BENCHMARKS = [
  { cluster: 'Pune auto-components (Chakan/Bhosari)', sector: 'auto_parts', sizeBand: '10-25 Cr', p10: 0.18, p25: 0.25, p50: 0.36, p75: 0.52, p90: 0.72, illustrative: true },
  { cluster: 'Nashik auto-components', sector: 'auto_parts', sizeBand: '10-25 Cr', p10: 0.17, p25: 0.24, p50: 0.35, p75: 0.50, p90: 0.70, illustrative: true },
  { cluster: 'Tirupur textiles', sector: 'textiles', sizeBand: '10-25 Cr', p10: 0.35, p25: 0.50, p50: 0.72, p75: 0.98, p90: 1.30, illustrative: true },
  { cluster: 'Ahmedabad chemicals', sector: 'chemicals', sizeBand: '10-25 Cr', p10: 0.42, p25: 0.60, p50: 0.88, p75: 1.25, p90: 1.70, illustrative: true },
  { cluster: 'All India — packaging', sector: 'packaging', sizeBand: '10-25 Cr', p10: 0.22, p25: 0.32, p50: 0.48, p75: 0.68, p90: 0.95, illustrative: true },
  { cluster: 'All India — general MSME', sector: 'other', sizeBand: '10-25 Cr', p10: 0.20, p25: 0.30, p50: 0.45, p75: 0.65, p90: 0.90, illustrative: true },
];

export async function seedLocal(a) {
  const base = new URL('./', import.meta.url);
  const ef = await (await fetch(new URL('emission_factors.json', base))).json();
  for (const v of ef.versions) await a.factors.saveVersion(v);
  await a.factors.setDefaultId(ef.default);
  await a.hsn.save(await (await fetch(new URL('hsn_map.json', base))).json());
  for (const b of BENCHMARKS) await a.benchmarks.save(b);

  const users = {};
  for (const acc of ACCOUNTS) users[acc.role] = await a.auth.signUp({ ...acc, verified: true });
  const sup = await a.companies.save({
    name: 'Sahyadri Precision Components Pvt Ltd', type: 'supplier', gstin: '27AAKCS4821M1ZQ', state: 'Maharashtra', discom: 'MSEDCL', sector: 'auto_parts',
    cluster: 'Pune auto-components (Chakan/Bhosari)', revenue: 184000000, output: 1250000, outputUnit: 'components', fyStart: 2025, onboarded: true,
    members: [{ uid: users.owner.id, role: 'owner', email: users.owner.email, name: users.owner.name }, { uid: users.accountant.id, role: 'accountant', email: users.accountant.email, name: users.accountant.name }],
  });
  await a.auth.updateProfile(users.owner.id, { companyId: sup.id }); await a.auth.updateProfile(users.accountant.id, { companyId: sup.id });
  const buy = await a.companies.save({ name: 'Vistara Automotive Systems Ltd', type: 'buyer', state: 'Maharashtra', sector: 'auto_parts', onboarded: true, members: [{ uid: users.buyer.id, role: 'buyer', email: users.buyer.email, name: users.buyer.name }] });
  await a.auth.updateProfile(users.buyer.id, { companyId: buy.id });
  const adm = await a.companies.save({ name: 'CarbonLedger Admin', type: 'admin', onboarded: true, members: [{ uid: users.admin.id, role: 'admin', email: users.admin.email, name: users.admin.name }] });
  await a.auth.updateProfile(users.admin.id, { companyId: adm.id });
}

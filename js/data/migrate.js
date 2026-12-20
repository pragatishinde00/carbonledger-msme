// One-time migration: copy Phase 1 IndexedDB records/documents/upgrades/passports into Firestore.
import { LocalAdapter } from './localAdapter.js?v=20261220b';

export async function migrateLocalToRemote(remote, targetCompanyId) {
  const local = new LocalAdapter();
  await local.init();
  const comps = await local.companies.listAll();
  const src = comps.find((c) => c.type === 'supplier') || comps[0];
  if (!src) return { documents: 0, records: 0, upgrades: 0, passports: 0 };

  const docs = await local.documents.list(src.id);
  const elec = await local.records.list(src.id, 'electricity');
  const fuel = await local.records.list(src.id, 'fuel');
  const pur = await local.records.list(src.id, 'purchase');
  const ups = await local.upgrades.list(src.id);
  const pps = await local.passports.list(src.id);

  for (const d of docs) await remote.documents.add(targetCompanyId, d);
  if (elec.length) await remote.records.addMany(targetCompanyId, 'electricity', elec);
  if (fuel.length) await remote.records.addMany(targetCompanyId, 'fuel', fuel);
  if (pur.length) await remote.records.addMany(targetCompanyId, 'purchase', pur);
  for (const u of ups) await remote.upgrades.save(targetCompanyId, u);
  for (const p of pps) await remote.passports.create(targetCompanyId, { ...p, companyId: targetCompanyId });

  return { documents: docs.length, records: elec.length + fuel.length + pur.length, upgrades: ups.length, passports: pps.length };
}

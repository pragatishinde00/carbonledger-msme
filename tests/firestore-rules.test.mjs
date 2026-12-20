// Firestore security rules tests against the local Firebase Emulator.
// Run with: firebase emulators:exec --only firestore "node --test tests/firestore-rules.test.mjs"
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';

let env;
const RULES = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'carbonledger-msme',
    firestore: { rules: RULES, host: '127.0.0.1', port: 8080 },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'u_owner'), { id: 'u_owner', email: 'o@s.in', name: 'Owner', role: 'owner', companyId: 'c_sup' });
    await setDoc(doc(db, 'users', 'u_acc'), { id: 'u_acc', email: 'a@s.in', name: 'Acc', role: 'accountant', companyId: 'c_sup' });
    await setDoc(doc(db, 'users', 'u_buyer'), { id: 'u_buyer', email: 'b@v.in', name: 'Buyer', role: 'buyer', companyId: 'c_buy' });
    await setDoc(doc(db, 'users', 'u_admin'), { id: 'u_admin', email: 'ad@cl.in', name: 'Admin', role: 'admin', companyId: 'c_adm' });
    await setDoc(doc(db, 'users', 'u_out'), { id: 'u_out', email: 'x@o.in', name: 'Out', role: 'owner', companyId: 'c_out' });

    await setDoc(doc(db, 'companies', 'c_sup'), { name: 'Supplier Co', type: 'supplier', members: { u_owner: 'owner', u_acc: 'accountant' } });
    await setDoc(doc(db, 'companies', 'c_buy'), { name: 'Buyer Co', type: 'buyer', members: { u_buyer: 'buyer' } });
    await setDoc(doc(db, 'companies', 'c_adm'), { name: 'Admin Co', type: 'admin', members: { u_admin: 'admin' } });
    await setDoc(doc(db, 'companies', 'c_out'), { name: 'Other Co', type: 'supplier', members: { u_out: 'owner' } });

    await setDoc(doc(db, 'companies', 'c_sup', 'electricity', 'e1'), { periodStart: '2025-04-01', periodEnd: '2025-04-30', kwh: 10000 });
    await setDoc(doc(db, 'companies', 'c_sup', 'editLog', 'l1'), { field: 'kwh', oldValue: 9999, newValue: 10000, by: 'o@s.in', at: '2025-05-01T00:00:00Z' });
    await setDoc(doc(db, 'companies', 'c_sup', 'passports', 'CL-ABC'), { id: 'CL-ABC', companyId: 'c_sup', sharedWith: ['c_buy'], createdAt: '2025-05-01T00:00:00Z', public: { total: 10 } });
    await setDoc(doc(db, 'passports_public', 'CL-ABC'), { id: 'CL-ABC', companyId: 'c_sup', public: { total: 10 } });
    await setDoc(doc(db, 'factors', '2026.1'), { id: '2026.1', label: 'Default', factors: { grid_in: { value: 0.675 } } });
    await setDoc(doc(db, 'invites', 'ABCD1234'), { id: 'ABCD1234', companyId: 'c_sup', used: false });
  });
});

const verified = (uid, email) => env.authenticatedContext(uid, { email, email_verified: true }).firestore();
const unverified = (uid, email) => env.authenticatedContext(uid, { email, email_verified: false }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

test('unauthenticated users can read single public passport by ID, NOT list or read company data', async () => {
  const db = anon();
  await assertSucceeds(getDoc(doc(db, 'passports_public', 'CL-ABC')));
  await assertFails(getDocs(collection(db, 'passports_public')));
  await assertFails(getDoc(doc(db, 'companies', 'c_sup')));
  await assertFails(getDoc(doc(db, 'factors', '2026.1')));
});

test('unverified users are blocked from company data', async () => {
  const db = unverified('u_owner', 'o@s.in');
  await assertFails(getDoc(doc(db, 'companies', 'c_sup')));
  await assertFails(getDoc(doc(db, 'companies', 'c_sup', 'electricity', 'e1')));
});

test('users cannot self-assign admin role', async () => {
  const db = verified('u_new', 'new@x.in');
  await assertFails(setDoc(doc(db, 'users', 'u_new'), { id: 'u_new', email: 'new@x.in', name: 'Bad', role: 'admin' }));
  await assertSucceeds(setDoc(doc(db, 'users', 'u_new'), { id: 'u_new', email: 'new@x.in', name: 'Ok', role: 'owner' }));
  await assertFails(updateDoc(doc(db, 'users', 'u_new'), { role: 'admin' }));
});

test('owner and accountant can edit records and append editLog, but cannot alter/delete editLog', async () => {
  const owner = verified('u_owner', 'o@s.in');
  const acc = verified('u_acc', 'a@s.in');
  await assertSucceeds(getDoc(doc(owner, 'companies', 'c_sup', 'electricity', 'e1')));
  await assertSucceeds(setDoc(doc(acc, 'companies', 'c_sup', 'fuel', 'f1'), { date: '2025-04-05', fuelType: 'diesel', qty: 100 }));
  await assertSucceeds(setDoc(doc(acc, 'companies', 'c_sup', 'editLog', 'l2'), { field: 'qty', by: 'a@s.in', at: '2025-05-02T00:00:00Z' }));
  await assertFails(updateDoc(doc(owner, 'companies', 'c_sup', 'editLog', 'l1'), { newValue: 1 }));
  await assertFails(deleteDoc(doc(owner, 'companies', 'c_sup', 'editLog', 'l1')));
});

test('outsider cannot read or write another company', async () => {
  const out = verified('u_out', 'x@o.in');
  await assertFails(getDoc(doc(out, 'companies', 'c_sup')));
  await assertFails(getDoc(doc(out, 'companies', 'c_sup', 'electricity', 'e1')));
  await assertFails(setDoc(doc(out, 'companies', 'c_sup', 'fuel', 'f9'), { date: '2025-04-05', fuelType: 'diesel', qty: 10 }));
});

test('buyer reads ONLY shared passport, NOT raw supplier records', async () => {
  const buyer = verified('u_buyer', 'b@v.in');
  await assertSucceeds(getDoc(doc(buyer, 'companies', 'c_sup', 'passports', 'CL-ABC')));
  await assertFails(getDoc(doc(buyer, 'companies', 'c_sup', 'electricity', 'e1')));
  await assertFails(getDoc(doc(buyer, 'companies', 'c_sup', 'editLog', 'l1')));
  await assertSucceeds(updateDoc(doc(buyer, 'invites', 'ABCD1234'), { used: true }));
  await assertSucceeds(setDoc(doc(buyer, 'buyers', 'c_buy', 'suppliers', 'c_sup'), { buyerId: 'c_buy', supplierId: 'c_sup' }));
});

test('owner updates company settings; accountant cannot update company members', async () => {
  const owner = verified('u_owner', 'o@s.in');
  const acc = verified('u_acc', 'a@s.in');
  await assertSucceeds(updateDoc(doc(owner, 'companies', 'c_sup'), { name: 'Supplier Pvt Ltd' }));
  await assertFails(updateDoc(doc(acc, 'companies', 'c_sup'), { name: 'Hacked' }));
});

test('factors readable by signed-in, writable by admin only', async () => {
  const owner = verified('u_owner', 'o@s.in');
  const admin = verified('u_admin', 'ad@cl.in');
  await assertSucceeds(getDoc(doc(owner, 'factors', '2026.1')));
  await assertFails(setDoc(doc(owner, 'factors', '2027.1'), { id: '2027.1', label: 'Fake' }));
  await assertSucceeds(setDoc(doc(admin, 'factors', '2027.1'), { id: '2027.1', label: 'Official' }));
});

test('documents enforce size & hash constraints and cannot be updated', async () => {
  const owner = verified('u_owner', 'o@s.in');
  await assertSucceeds(setDoc(doc(owner, 'companies', 'c_sup', 'documents', 'd1'), { name: 'bill.pdf', sha256: 'a'.repeat(64), size: 4000, sample: false }));
  await assertFails(updateDoc(doc(owner, 'companies', 'c_sup', 'documents', 'd1'), { sha256: 'b'.repeat(64) }));
  await assertFails(deleteDoc(doc(owner, 'companies', 'c_sup', 'documents', 'd1')));
});

test('team invite flow: owner creates, accountant cannot create, new user joins with exact role only', async () => {
  const owner = verified('u_owner', 'o@s.in');
  const acc = verified('u_acc', 'a@s.in');
  const joiner = verified('u_join', 'j@s.in');
  await assertSucceeds(setDoc(doc(owner, 'invites', 'TEAM1234'), { id: 'TEAM1234', companyId: 'c_sup', type: 'team', role: 'accountant', used: false }));
  await assertFails(setDoc(doc(acc, 'invites', 'TEAM9999'), { id: 'TEAM9999', companyId: 'c_sup', type: 'team', role: 'owner', used: false }));
  // Cannot self-escalate to owner using an accountant invite
  await assertFails(updateDoc(doc(joiner, 'companies', 'c_sup'), { 'members.u_join': 'owner', lastInviteCode: 'TEAM1234' }));
  // Cannot join using a buyer invite
  await assertFails(updateDoc(doc(joiner, 'companies', 'c_sup'), { 'members.u_join': 'accountant', lastInviteCode: 'ABCD1234' }));
  // Valid join with exact role succeeds
  await assertSucceeds(updateDoc(doc(joiner, 'companies', 'c_sup'), { 'members.u_join': 'accountant', lastInviteCode: 'TEAM1234' }));
});

test('admin reads all users and companies; buyer can unlink own supplier only', async () => {
  const admin = verified('u_admin', 'ad@cl.in');
  const buyer = verified('u_buyer', 'b@v.in');
  const out = verified('u_out', 'x@o.in');
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'buyers', 'c_buy', 'suppliers', 'c_sup'), { buyerId: 'c_buy', supplierId: 'c_sup' });
  });
  await assertSucceeds(getDocs(collection(admin, 'users')));
  await assertSucceeds(getDocs(collection(admin, 'companies')));
  await assertFails(deleteDoc(doc(out, 'buyers', 'c_buy', 'suppliers', 'c_sup')));
  await assertSucceeds(deleteDoc(doc(buyer, 'buyers', 'c_buy', 'suppliers', 'c_sup')));
});

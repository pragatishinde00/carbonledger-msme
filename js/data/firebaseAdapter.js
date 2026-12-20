// FirebaseAdapter (Phase 2): implements the exact same interface as LocalAdapter.
// Uses ONLY Firebase Authentication (Email/Password) + Cloud Firestore (Spark plan).
// Files/bytes are NEVER uploaded — only extracted numbers, metadata and SHA-256 hashes.
import { FIREBASE_CONFIG, EMULATOR } from '../firebase-config.js?v=20261220b';

const SDK = '11.10.0';
const BASE = `https://www.gstatic.com/firebasejs/${SDK}/`;
const now = () => new Date().toISOString();
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

export function randomPassportId() {
  const a = crypto.getRandomValues(new Uint8Array(16));
  const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'CL-' + [...a].map((x) => al[x % 32]).join('');
}

const recCol = (kind) => (kind === 'purchase' ? 'purchases' : kind === 'fuel' ? 'fuel' : 'electricity');

/** Recursively strip `undefined` values because Cloud Firestore forbids them. */
function clean(v) {
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : clean(x)));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) if (val !== undefined) o[k] = clean(val);
    return o;
  }
  return v;
}

/** Convert UI members array <-> Firestore members map ({ uid: role }) while preserving memberMeta. */
function companyToFs(c) {
  const out = { ...c };
  if (Array.isArray(c.members)) {
    const map = {};
    const meta = {};
    for (const m of c.members) {
      map[m.uid] = m.role;
      meta[m.uid] = { email: m.email || '', name: m.name || '', role: m.role };
    }
    out.members = map;
    out.memberMeta = meta;
  }
  return out;
}
function companyFromFs(id, d) {
  if (!d) return null;
  const meta = d.memberMeta || {};
  const map = d.members || {};
  const uids = new Set([...Object.keys(map), ...Object.keys(meta)]);
  const members = [...uids].map((k) => ({
    uid: k,
    role: map[k] || (meta[k] && meta[k].role) || 'owner',
    email: (meta[k] && meta[k].email) || '',
    name: (meta[k] && meta[k].name) || '',
  }));
  return { id, ...d, members };
}

export class FirebaseAdapter {
  constructor(config = FIREBASE_CONFIG) {
    this.kind = 'firebase';
    this._config = config;
    this._ready = null;
    this._app = null;
    this._auth = null;
    this._db = null;
    this._recCompany = new Map(); // recId -> { companyId, kind } cache for update/remove
    this._docCompany = new Map(); // docId -> companyId cache
    this._upCompany = new Map();  // upgradeId -> companyId cache
    this._ppCompany = new Map();  // passportId -> companyId cache
    this._sdk = null;
  }

  async init() {
    if (this._ready) return this._ready;
    this._ready = (async () => {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(BASE + 'firebase-app.js'),
        import(BASE + 'firebase-auth.js'),
        import(BASE + 'firebase-firestore.js'),
      ]);
      this._sdk = { appMod, authMod, fsMod };
      this._app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(this._config);
      this._auth = authMod.getAuth(this._app);
      // Persist auth across Chrome close / PC power off; our 15-min idle guard enforces expiry.
      if (authMod.setPersistence && authMod.browserLocalPersistence) {
        try { await authMod.setPersistence(this._auth, authMod.browserLocalPersistence); } catch {}
      }

      const emuParam = new URLSearchParams(location.search).get('emulator');
      if (emuParam === '1') sessionStorage.setItem('cl_emulator', '1');
      if (emuParam === '0') sessionStorage.removeItem('cl_emulator');
      const useEmu = EMULATOR.enabled || emuParam === '1' || sessionStorage.getItem('cl_emulator') === '1';
      if (useEmu) {
        this._db = fsMod.getFirestore(this._app);
        try { authMod.connectAuthEmulator(this._auth, EMULATOR.authUrl, { disableWarnings: true }); } catch {}
        try { fsMod.connectFirestoreEmulator(this._db, EMULATOR.firestoreHost, EMULATOR.firestorePort); } catch {}
      } else {
        // Offline persistence cuts Spark read usage significantly across reloads.
        try {
          this._db = fsMod.initializeFirestore(this._app, {
            localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
          });
        } catch {
          this._db = fsMod.getFirestore(this._app);
        }
      }
    })();
    return this._ready;
  }

  get _fs() { return this._sdk.fsMod; }
  get _au() { return this._sdk.authMod; }
  _doc(...p) { return this._fs.doc(this._db, ...p); }
  _col(...p) { return this._fs.collection(this._db, ...p); }

  async _getFreshDoc(ref) {
    if (this._fs.getDocFromServer) {
      try { return await this._fs.getDocFromServer(ref); }
      catch (e) {
        if (e && e.code === 'permission-denied') throw e;
        return this._fs.getDoc(ref);
      }
    }
    return this._fs.getDoc(ref);
  }

  async _userProfile(fbUser) {
    if (!fbUser) return null;
    const ref = this._doc('users', fbUser.uid);
    let snap = null;
    try {
      snap = await this._getFreshDoc(ref);
    } catch (e) {
      // Right after signIn, Firestore's WebChannel can briefly lag behind Auth token propagation; refresh & retry once.
      try {
        await fbUser.getIdToken(true).catch(() => {});
        await new Promise((r) => setTimeout(r, 250));
        snap = await this._getFreshDoc(ref);
      } catch (e2) {
        console.warn('Could not read user profile:', e2 && e2.message ? e2.message : e2);
        try { snap = await this._fs.getDoc(ref); } catch {}
      }
    }
    const d = snap && snap.exists() ? snap.data() : {};
    return {
      id: fbUser.uid,
      email: fbUser.email,
      name: d.name || fbUser.displayName || fbUser.email,
      role: d.role || 'owner',
      verified: Boolean(fbUser.emailVerified),
      companyId: d.companyId || null,
      lang: d.lang || 'en',
      createdAt: d.createdAt || now(),
    };
  }

  // ---------- auth ----------
  auth = {
    signUp: async ({ email, password, name, role = 'owner' }) => {
      await this.init();
      email = email.trim().toLowerCase();
      if (role === 'admin') role = 'owner'; // admin is granted only via console/admin
      const cred = await this._au.createUserWithEmailAndPassword(this._auth, email, password);
      if (name) await this._au.updateProfile(cred.user, { displayName: name });
      const profile = { id: cred.user.uid, email, name: name || email, role, verified: false, companyId: null, lang: 'en', createdAt: now() };
      await this._fs.setDoc(this._doc('users', cred.user.uid), profile);
      try { await this._au.sendEmailVerification(cred.user); } catch {}
      return profile;
    },
    signIn: async (email, password) => {
      await this.init();
      const cred = await this._au.signInWithEmailAndPassword(this._auth, (email || '').trim().toLowerCase(), password);
      await cred.user.reload().catch(() => {});
      await cred.user.getIdToken(true).catch(() => {});
      return this._userProfile(this._auth.currentUser || cred.user);
    },
    signOut: async () => { await this.init(); await this._au.signOut(this._auth); },
    current: async () => {
      await this.init();
      if (this._auth.currentUser) {
        await this._auth.currentUser.reload().catch(() => {});
        return this._userProfile(this._auth.currentUser);
      }
      return new Promise((res) => {
        const unsub = this._au.onAuthStateChanged(this._auth, async (u) => { unsub(); res(await this._userProfile(u)); });
      });
    },
    onAuthChanged: (cb) => {
      let unsub = () => {};
      this.init().then(() => { unsub = this._au.onAuthStateChanged(this._auth, async (u) => cb(await this._userProfile(u))); });
      return () => unsub();
    },
    sendPasswordReset: async (email) => {
      await this.init();
      await this._au.sendPasswordResetEmail(this._auth, (email || '').trim().toLowerCase());
      return { sent: true, simulated: false };
    },
    resetPassword: async () => { throw new Error('Use the reset link sent to your email.'); },
    verifyEmail: async () => {
      await this.init();
      const u = this._auth.currentUser;
      if (!u) throw new Error('Sign in first.');
      await u.reload();
      if (!u.emailVerified) {
        await this._au.sendEmailVerification(u);
        throw new Error('Verification email sent. Click the link in your inbox, then press this button again.');
      }
      await u.getIdToken(true); // refresh JWT so Firestore rules see email_verified == true immediately
      await this._fs.updateDoc(this._doc('users', u.uid), { verified: true }).catch(() => {});
      return this._userProfile(u);
    },
    pendingVerifyId: () => (this._auth && this._auth.currentUser && !this._auth.currentUser.emailVerified ? this._auth.currentUser.uid : null),
    updateProfile: async (id, patch) => {
      await this.init();
      const ref = this._doc('users', id);
      const data = clean(patch);
      try {
        await this._fs.updateDoc(ref, data);
      } catch (e) {
        if (e && e.code === 'not-found' && this._auth.currentUser && this._auth.currentUser.uid === id) {
          const u = this._auth.currentUser;
          await this._fs.setDoc(ref, clean({
            id, email: u.email, name: u.displayName || u.email,
            role: 'owner', verified: Boolean(u.emailVerified), lang: 'en', createdAt: now(), ...data,
          }));
        } else throw e;
      }
      return this._userProfile(this._auth.currentUser);
    },
    listUsers: async () => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('users'), this._fs.limit(200)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    setRole: async (id, role) => {
      await this.init();
      await this._fs.updateDoc(this._doc('users', id), { role });
    },
  };

  // ---------- companies ----------
  companies = {
    get: async (id) => {
      await this.init();
      const snap = await this._getFreshDoc(this._doc('companies', id));
      return snap.exists() ? companyFromFs(snap.id, snap.data()) : null;
    },
    save: async (c) => {
      await this.init();
      const id = c.id || uid();
      const ts = now();
      const data = clean(companyToFs({ ...c, id, updatedAt: ts, createdAt: c.createdAt || ts }));
      await this._fs.setDoc(this._doc('companies', id), data, { merge: true });
      return companyFromFs(id, data);
    },
    forUser: async (userId) => {
      await this.init();
      try {
        const u = await this._getFreshDoc(this._doc('users', userId));
        if (u.exists() && u.data().companyId) {
          const c = await this.companies.get(u.data().companyId);
          if (c) return c;
        }
      } catch {}
      const q = this._fs.query(this._col('companies'), this._fs.where(`members.${userId}`, 'in', ['owner', 'accountant', 'buyer', 'admin']), this._fs.limit(1));
      const snap = await this._fs.getDocs(q);
      return snap.empty ? null : companyFromFs(snap.docs[0].id, snap.docs[0].data());
    },
    listAll: async () => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('companies'), this._fs.limit(200)));
      return snap.docs.map((d) => companyFromFs(d.id, d.data()));
    },
    addMember: async () => { throw new Error('In Firebase mode, share your invite or ask the admin to assign an account UID to your company.'); },
    removeMember: async (companyId, userId) => {
      await this.init();
      const ref = this._doc('companies', companyId);
      await this._fs.updateDoc(ref, { [`members.${userId}`]: this._fs.deleteField(), [`memberMeta.${userId}`]: this._fs.deleteField() });
    },
  };

  // ---------- documents (metadata + SHA-256 hash only; never the file) ----------
  documents = {
    add: async (companyId, d) => {
      await this.init();
      const id = d.id || uid();
      const rec = clean({ ...d, id, companyId, addedAt: d.addedAt || now(), size: Math.max(0, Math.round(Number(d.size) || 0)) });
      await this._fs.setDoc(this._doc('companies', companyId, 'documents', id), rec);
      this._docCompany.set(id, companyId);
      return rec;
    },
    list: async (companyId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('companies', companyId, 'documents'), this._fs.limit(500)));
      return snap.docs.map((d) => { this._docCompany.set(d.id, companyId); return { id: d.id, ...d.data() }; });
    },
    get: async (id) => {
      await this.init();
      const cid = this._docCompany.get(id);
      if (!cid) return null;
      const snap = await this._fs.getDoc(this._doc('companies', cid, 'documents', id));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    remove: async (id) => {
      await this.init();
      const cid = this._docCompany.get(id);
      if (cid) await this._fs.deleteDoc(this._doc('companies', cid, 'documents', id));
    },
    findByHash: async (companyId, sha) => {
      await this.init();
      const q = this._fs.query(this._col('companies', companyId, 'documents'), this._fs.where('sha256', '==', sha), this._fs.limit(1));
      const snap = await this._fs.getDocs(q);
      return snap.empty ? null : { id: snap.docs[0].id, ...snap.docs[0].data() };
    },
  };

  // ---------- records: electricity | fuel | purchase ----------
  records = {
    add: async (companyId, kind, rec) => {
      await this.init();
      const id = rec.id || uid();
      const obj = clean({ ...rec, id, companyId, kind, createdAt: rec.createdAt || now() });
      await this._fs.setDoc(this._doc('companies', companyId, recCol(kind), id), obj);
      this._recCompany.set(id, { companyId, kind });
      return obj;
    },
    addMany: async (companyId, kind, recs) => {
      await this.init();
      const out = [];
      const colName = recCol(kind);
      // Batched writes (<= 400 per batch) for Spark efficiency & atomicity
      for (let i = 0; i < recs.length; i += 400) {
        const batch = this._fs.writeBatch(this._db);
        const slice = recs.slice(i, i + 400);
        for (const r of slice) {
          const id = r.id || uid();
          const obj = clean({ ...r, id, companyId, kind, createdAt: r.createdAt || now() });
          batch.set(this._doc('companies', companyId, colName, id), obj);
          this._recCompany.set(id, { companyId, kind });
          out.push(obj);
        }
        await batch.commit();
      }
      return out;
    },
    list: async (companyId, kind) => {
      await this.init();
      const kinds = kind ? [kind] : ['electricity', 'fuel', 'purchase'];
      const out = [];
      for (const k of kinds) {
        const snap = await this._fs.getDocs(this._fs.query(this._col('companies', companyId, recCol(k)), this._fs.limit(1000)));
        for (const d of snap.docs) {
          this._recCompany.set(d.id, { companyId, kind: k });
          out.push({ id: d.id, kind: k, ...d.data() });
        }
      }
      return out;
    },
    update: async (id, patch, by, reason) => {
      await this.init();
      const meta = this._recCompany.get(id);
      if (!meta) throw new Error('Record not found in session cache. Reload Records and try again.');
      const ref = this._doc('companies', meta.companyId, recCol(meta.kind), id);
      const snap = await this._fs.getDoc(ref);
      if (!snap.exists()) throw new Error('Record not found');
      const cur = snap.data();
      const batch = this._fs.writeBatch(this._db);
      for (const k of Object.keys(patch)) {
        if (String(cur[k]) !== String(patch[k])) {
          const eid = uid();
          batch.set(this._doc('companies', meta.companyId, 'editLog', eid), {
            id: eid, companyId: meta.companyId, recordId: id, kind: meta.kind,
            field: k, oldValue: cur[k] ?? null, newValue: patch[k] ?? null,
            by: by || 'unknown', at: now(), reason: reason || '',
          });
        }
      }
      const next = clean({ ...cur, ...patch, updatedAt: now() });
      batch.set(ref, next);
      await batch.commit();
      return { id, ...next };
    },
    remove: async (id) => {
      await this.init();
      const meta = this._recCompany.get(id);
      if (!meta) return;
      await this._fs.deleteDoc(this._doc('companies', meta.companyId, recCol(meta.kind), id));
    },
    removeSample: async (companyId) => {
      await this.init();
      for (const colName of ['electricity', 'fuel', 'purchases', 'documents']) {
        const snap = await this._fs.getDocs(this._fs.query(this._col('companies', companyId, colName), this._fs.where('sample', '==', true)));
        if (snap.empty) continue;
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = this._fs.writeBatch(this._db);
          for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
          await batch.commit();
        }
      }
    },
  };

  editLog = {
    add: async (e) => {
      await this.init();
      const id = e.id || uid();
      const rec = clean({ id, at: now(), ...e });
      await this._fs.setDoc(this._doc('companies', e.companyId, 'editLog', id), rec);
      return rec;
    },
    list: async (companyId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('companies', companyId, 'editLog'), this._fs.orderBy('at', 'desc'), this._fs.limit(300)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
  };

  results = {
    get: async (companyId, fy) => {
      await this.init();
      const snap = await this._fs.getDoc(this._doc('companies', companyId, 'results', String(fy)));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    save: async (companyId, fy, data) => {
      await this.init();
      const obj = clean({ id: String(fy), companyId, fy, savedAt: now(), ...data });
      await this._fs.setDoc(this._doc('companies', companyId, 'results', String(fy)), obj);
      return obj;
    },
  };

  upgrades = {
    list: async (companyId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._col('companies', companyId, 'upgrades'));
      return snap.docs.map((d) => { this._upCompany.set(d.id, companyId); return { id: d.id, ...d.data() }; });
    },
    save: async (companyId, u) => {
      await this.init();
      const id = u.id || uid();
      const obj = clean({ ...u, id, companyId, updatedAt: now() });
      await this._fs.setDoc(this._doc('companies', companyId, 'upgrades', id), obj);
      this._upCompany.set(id, companyId);
      return obj;
    },
    remove: async (id) => {
      await this.init();
      const cid = this._upCompany.get(id);
      if (cid) await this._fs.deleteDoc(this._doc('companies', cid, 'upgrades', id));
    },
  };

  // ---------- passports ----------
  passports = {
    create: async (companyId, p) => {
      await this.init();
      const id = p.id || randomPassportId();
      const obj = clean({ companyId, createdAt: now(), sharedWith: [], ...p, id });
      const batch = this._fs.writeBatch(this._db);
      batch.set(this._doc('companies', companyId, 'passports', id), obj);
      batch.set(this._doc('passports_public', id), { id, companyId, createdAt: obj.createdAt, public: obj.public });
      await batch.commit();
      this._ppCompany.set(id, companyId);
      return obj;
    },
    list: async (companyId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._col('companies', companyId, 'passports'));
      return snap.docs.map((d) => { this._ppCompany.set(d.id, companyId); return { id: d.id, ...d.data() }; }).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    },
    getPublic: async (id) => {
      await this.init();
      const snap = await this._fs.getDoc(this._doc('passports_public', id));
      return snap.exists() ? snap.data().public : null;
    },
    get: async (id) => {
      await this.init();
      const cid = this._ppCompany.get(id);
      if (cid) {
        const s = await this._fs.getDoc(this._doc('companies', cid, 'passports', id));
        if (s.exists()) return { id: s.id, ...s.data() };
      }
      const pub = await this._fs.getDoc(this._doc('passports_public', id));
      return pub.exists() ? { id: pub.id, ...pub.data() } : null;
    },
    share: async (id, buyerCompanyId, on = true) => {
      await this.init();
      const cid = this._ppCompany.get(id);
      if (!cid) throw new Error('Passport company not loaded.');
      await this._fs.updateDoc(this._doc('companies', cid, 'passports', id), {
        sharedWith: on ? this._fs.arrayUnion(buyerCompanyId) : this._fs.arrayRemove(buyerCompanyId),
      });
    },
    sharedWithBuyer: async (buyerCompanyId) => {
      await this.init();
      const q = this._fs.query(this._fs.collectionGroup(this._db, 'passports'), this._fs.where('sharedWith', 'array-contains', buyerCompanyId), this._fs.orderBy('createdAt', 'desc'));
      const snap = await this._fs.getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
  };

  // ---------- reference data ----------
  benchmarks = {
    list: async () => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('benchmarks'), this._fs.limit(200)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    save: async (b) => {
      await this.init();
      const id = b.id || uid();
      const obj = { ...b, id };
      await this._fs.setDoc(this._doc('benchmarks', id), obj);
      return obj;
    },
    remove: async (id) => { await this.init(); await this._fs.deleteDoc(this._doc('benchmarks', id)); },
  };

  factors = {
    list: async () => {
      await this.init();
      try {
        const snap = await this._fs.getDocs(this._col('factors'));
        if (!snap.empty) return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
      } catch {}
      const ef = await (await fetch(new URL('./emission_factors.json', import.meta.url))).json();
      return ef.versions;
    },
    get: async (id) => {
      await this.init();
      const snap = await this._fs.getDoc(this._doc('factors', id));
      return snap.exists() ? { id: snap.id, ...snap.data() } : null;
    },
    saveVersion: async (v) => {
      await this.init();
      // Preserve bundled baseline versions if this is the very first factor write in Firestore.
      const existing = await this._fs.getDocs(this._fs.query(this._col('factors'), this._fs.limit(1)));
      if (existing.empty) {
        const ef = await (await fetch(new URL('./emission_factors.json', import.meta.url))).json();
        const batch = this._fs.writeBatch(this._db);
        for (const baseV of ef.versions) if (baseV.id !== v.id) batch.set(this._doc('factors', baseV.id), clean(baseV));
        batch.set(this._doc('factors', v.id), clean(v));
        batch.set(this._doc('meta', 'factorDefault'), { value: ef.default });
        await batch.commit();
        return v;
      }
      await this._fs.setDoc(this._doc('factors', v.id), clean(v));
      return v;
    },
    getDefaultId: async () => {
      await this.init();
      try {
        const snap = await this._fs.getDoc(this._doc('meta', 'factorDefault'));
        return snap.exists() ? snap.data().value : '2026.1';
      } catch { return '2026.1'; }
    },
    setDefaultId: async (value) => { await this.init(); await this._fs.setDoc(this._doc('meta', 'factorDefault'), { value }); },
  };

  hsn = {
    get: async () => {
      await this.init();
      const snap = await this._fs.getDoc(this._doc('hsnMap', 'current'));
      if (snap.exists()) return snap.data();
      return (await fetch(new URL('./hsn_map.json', import.meta.url))).json();
    },
    save: async (map) => { await this.init(); await this._fs.setDoc(this._doc('hsnMap', 'current'), clean({ ...map, id: 'current' })); },
  };

  // ---------- buyer <-> supplier & team invites ----------
  invites = {
    create: async (companyId, opts = {}) => {
      await this.init();
      const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      const a = crypto.getRandomValues(new Uint8Array(8));
      const code = [...a].map((x) => al[x % 32]).join('');
      const type = opts.type === 'team' ? 'team' : 'buyer';
      const role = type === 'team' ? (opts.role === 'owner' ? 'owner' : 'accountant') : null;
      const obj = clean({ id: code, companyId, type, ...(role ? { role } : {}), createdAt: now(), used: false });
      await this._fs.setDoc(this._doc('invites', code), obj);
      return obj;
    },
    redeem: async (buyerCompanyId, code) => {
      await this.init();
      const cleanCode = (code || '').trim().toUpperCase();
      const ref = this._doc('invites', cleanCode);
      const snap = await this._fs.getDoc(ref);
      if (!snap.exists()) throw new Error('Invite code not found.');
      const inv = snap.data();
      if (inv.type && inv.type !== 'buyer') throw new Error('This is a team invite code, not a buyer link code.');
      if (inv.used) throw new Error('Invite code was already used.');
      const batch = this._fs.writeBatch(this._db);
      batch.update(ref, { used: true });
      const link = { id: inv.companyId, buyerId: buyerCompanyId, supplierId: inv.companyId, linkedAt: now() };
      batch.set(this._doc('buyers', buyerCompanyId, 'suppliers', inv.companyId), link);
      await batch.commit();
      return link;
    },
    redeemTeam: async (user, code) => {
      await this.init();
      const cleanCode = (code || '').trim().toUpperCase();
      const ref = this._doc('invites', cleanCode);
      const snap = await this._fs.getDoc(ref);
      if (!snap.exists()) throw new Error('Team invite code not found.');
      const inv = snap.data();
      if (inv.type !== 'team') throw new Error('This is a buyer link code, not a team invite code.');
      if (inv.used) throw new Error('Team invite code was already used.');
      const role = inv.role === 'owner' ? 'owner' : 'accountant';
      const batch = this._fs.writeBatch(this._db);
      batch.update(this._doc('companies', inv.companyId), {
        [`members.${user.id}`]: role,
        [`memberMeta.${user.id}`]: { email: user.email || '', name: user.name || '', role },
        lastInviteCode: cleanCode,
        updatedAt: now(),
      });
      batch.update(ref, { used: true });
      await batch.commit();
      await this.auth.updateProfile(user.id, { companyId: inv.companyId });
      const company = await this.companies.get(inv.companyId);
      return { company, role };
    },
    listForCompany: async (companyId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._col('invites'), this._fs.where('companyId', '==', companyId)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    revoke: async (code) => {
      await this.init();
      await this._fs.deleteDoc(this._doc('invites', (code || '').trim().toUpperCase()));
    },
  };

  links = {
    forBuyer: async (buyerId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._col('buyers', buyerId, 'suppliers'));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    forSupplier: async (supplierId) => {
      await this.init();
      const snap = await this._fs.getDocs(this._fs.query(this._fs.collectionGroup(this._db, 'suppliers'), this._fs.where('supplierId', '==', supplierId)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    remove: async (buyerId, supplierId) => {
      await this.init();
      if (!buyerId || !supplierId) throw new Error('Buyer and supplier IDs are required to unlink.');
      await this._fs.deleteDoc(this._doc('buyers', buyerId, 'suppliers', supplierId));
    },
  };

  async wipeAll() { /* Cloud data is never wiped from client. */ }
}

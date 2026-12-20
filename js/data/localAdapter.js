// LocalAdapter: IndexedDB + localStorage implementation of the repository interface (Phase 1).
// FirebaseAdapter (Phase 2) must expose exactly the same methods.
const DB_NAME = 'carbonledger', DB_VER = 1;
const STORES = ['users', 'companies', 'documents', 'records', 'editLog', 'results', 'upgrades', 'passports', 'benchmarks', 'factors', 'hsn', 'invites', 'links', 'meta'];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const now = () => new Date().toISOString();

function open() {
  return new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, DB_VER);
    rq.onupgradeneeded = () => { for (const s of STORES) if (!rq.result.objectStoreNames.contains(s)) rq.result.createObjectStore(s, { keyPath: 'id' }); };
    rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
  });
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function hashPw(pw, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return { salt: b64(salt), hash: b64(bits) };
}
export function randomPassportId() {
  const a = crypto.getRandomValues(new Uint8Array(16)); const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'CL-' + [...a].map((x) => al[x % 32]).join('');
}

export class LocalAdapter {
  constructor() { this.kind = 'local'; this._db = null; this._listeners = new Set(); this._ready = null; }
  async _open() { if (!this._db) this._db = await open(); return this._db; }
  _tx(store, mode = 'readonly') { return this._open().then((db) => db.transaction(store, mode).objectStore(store)); }
  _req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async _get(s, id) { return this._req((await this._tx(s)).get(id)); }
  async _all(s) { return this._req((await this._tx(s)).getAll()); }
  async _put(s, o) { await this._req((await this._tx(s, 'readwrite')).put(o)); return o; }
  async _del(s, id) { await this._req((await this._tx(s, 'readwrite')).delete(id)); }
  async _clear(s) { await this._req((await this._tx(s, 'readwrite')).clear()); }
  async _where(s, fn) { return (await this._all(s)).filter(fn); }

  async init(seedFn) {
    if (this._ready) return this._ready;
    this._ready = (async () => {
      await this._open();
      const m = await this._get('meta', 'seeded');
      if (!m && seedFn) { await seedFn(this); await this._put('meta', { id: 'seeded', at: now() }); }
    })();
    return this._ready;
  }

  // ---------- auth ----------
  auth = {
    signUp: async ({ email, password, name, role = 'owner', verified = false }) => {
      email = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Enter a valid email address.');
      if ((password || '').length < 8) throw new Error('Password must be at least 8 characters.');
      if ((await this._where('users', (u) => u.email === email)).length) throw new Error('An account with this email already exists.');
      const { salt, hash } = await hashPw(password);
      const u = { id: uid(), email, name, role, salt, hash, verified, createdAt: now(), companyId: null, lang: 'en' };
      await this._put('users', u);
      if (!verified) localStorage.setItem('cl_pending_verify', u.id);
      return this._pub(u);
    },
    signIn: async (email, password) => {
      email = (email || '').trim().toLowerCase();
      const u = (await this._where('users', (x) => x.email === email))[0];
      if (!u) throw new Error('Wrong email or password.');
      const { hash } = await hashPw(password, u.salt);
      if (hash !== u.hash) throw new Error('Wrong email or password.');
      localStorage.setItem('cl_session', u.id); this._emit(this._pub(u)); return this._pub(u);
    },
    signOut: async () => { localStorage.removeItem('cl_session'); this._emit(null); },
    current: async () => { const id = localStorage.getItem('cl_session'); if (!id) return null; const u = await this._get('users', id); return u ? this._pub(u) : null; },
    onAuthChanged: (cb) => { this._listeners.add(cb); this.auth.current().then(cb); return () => this._listeners.delete(cb); },
    sendPasswordReset: async (email) => { const u = (await this._where('users', (x) => x.email === email.trim().toLowerCase()))[0]; return { sent: true, simulated: true, token: u ? u.id : null }; },
    resetPassword: async (token, newPassword) => { const u = await this._get('users', token); if (!u) throw new Error('Reset link is not valid.'); if (newPassword.length < 8) throw new Error('Password must be at least 8 characters.'); Object.assign(u, await hashPw(newPassword)); await this._put('users', u); },
    verifyEmail: async (id) => { const u = await this._get('users', id || localStorage.getItem('cl_pending_verify')); if (!u) throw new Error('Nothing to verify.'); u.verified = true; await this._put('users', u); localStorage.removeItem('cl_pending_verify'); return this._pub(u); },
    pendingVerifyId: () => localStorage.getItem('cl_pending_verify'),
    updateProfile: async (id, patch) => { const u = await this._get('users', id); Object.assign(u, patch); await this._put('users', u); this._emit(this._pub(u)); return this._pub(u); },
    listUsers: async () => (await this._all('users')).map((u) => this._pub(u)),
    setRole: async (id, role) => { const u = await this._get('users', id); u.role = role; await this._put('users', u); },
  };
  _pub(u) { const { salt, hash, ...rest } = u; return rest; }
  _emit(u) { for (const cb of this._listeners) cb(u); }

  // ---------- companies ----------
  companies = {
    get: (id) => this._get('companies', id),
    save: async (c) => { c.id ||= uid(); c.updatedAt = now(); c.createdAt ||= c.updatedAt; return this._put('companies', c); },
    forUser: async (userId) => (await this._where('companies', (c) => (c.members || []).some((m) => m.uid === userId)))[0] || null,
    listAll: () => this._all('companies'),
    addMember: async (companyId, email, role) => {
      const u = (await this._where('users', (x) => x.email === email.trim().toLowerCase()))[0];
      if (!u) throw new Error('No account with that email. Ask them to register first.');
      const c = await this._get('companies', companyId);
      if ((c.members || []).some((m) => m.uid === u.id)) throw new Error('Already a member.');
      c.members = [...(c.members || []), { uid: u.id, role, email: u.email, name: u.name }]; await this._put('companies', c);
      u.companyId = c.id; await this._put('users', u); return c;
    },
    removeMember: async (companyId, userId) => { const c = await this._get('companies', companyId); c.members = c.members.filter((m) => m.uid !== userId); await this._put('companies', c); },
  };

  // ---------- documents (metadata + hash only; never the file) ----------
  documents = {
    add: async (companyId, d) => this._put('documents', { id: uid(), companyId, addedAt: now(), ...d }),
    list: (companyId) => this._where('documents', (d) => d.companyId === companyId),
    get: (id) => this._get('documents', id),
    remove: (id) => this._del('documents', id),
    findByHash: async (companyId, sha) => (await this._where('documents', (d) => d.companyId === companyId && d.sha256 === sha))[0] || null,
  };

  // ---------- records: kind = electricity | fuel | purchase ----------
  records = {
    add: async (companyId, kind, rec) => this._put('records', { id: uid(), companyId, kind, createdAt: now(), ...rec }),
    addMany: async (companyId, kind, recs) => { const out = []; for (const r of recs) out.push(await this.records.add(companyId, kind, r)); return out; },
    list: (companyId, kind) => this._where('records', (r) => r.companyId === companyId && (!kind || r.kind === kind)),
    update: async (id, patch, by, reason) => {
      const r = await this._get('records', id); if (!r) throw new Error('Record not found');
      for (const k of Object.keys(patch)) if (String(r[k]) !== String(patch[k])) await this._put('editLog', { id: uid(), companyId: r.companyId, recordId: id, kind: r.kind, field: k, oldValue: r[k] ?? null, newValue: patch[k], by: by || 'unknown', at: now(), reason: reason || '' });
      Object.assign(r, patch, { updatedAt: now() }); return this._put('records', r);
    },
    remove: (id) => this._del('records', id),
    removeSample: async (companyId) => {
      for (const s of ['records', 'documents']) for (const r of await this._where(s, (x) => x.companyId === companyId && x.sample)) await this._del(s, r.id);
    },
  };
  editLog = {
    add: (e) => this._put('editLog', { id: uid(), at: now(), ...e }),
    list: async (companyId) => (await this._where('editLog', (e) => e.companyId === companyId)).sort((a, b) => b.at.localeCompare(a.at)),
  };

  results = {
    get: (companyId, fy) => this._get('results', `${companyId}:${fy}`),
    save: (companyId, fy, data) => this._put('results', { id: `${companyId}:${fy}`, companyId, fy, savedAt: now(), ...data }),
  };
  upgrades = {
    list: (companyId) => this._where('upgrades', (u) => u.companyId === companyId),
    save: (companyId, u) => this._put('upgrades', { id: u.id || uid(), companyId, ...u, updatedAt: now() }),
    remove: (id) => this._del('upgrades', id),
  };

  // ---------- passports ----------
  passports = {
    create: async (companyId, p) => this._put('passports', { companyId, createdAt: now(), sharedWith: [], ...p, id: p.id || randomPassportId() }),
    list: (companyId) => this._where('passports', (p) => p.companyId === companyId).then((l) => l.sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    getPublic: async (id) => { const p = await this._get('passports', id); return p ? p.public : null; },
    get: (id) => this._get('passports', id),
    share: async (id, buyerCompanyId, on = true) => { const p = await this._get('passports', id); const s = new Set(p.sharedWith || []); on ? s.add(buyerCompanyId) : s.delete(buyerCompanyId); p.sharedWith = [...s]; return this._put('passports', p); },
    sharedWithBuyer: async (buyerCompanyId) => this._where('passports', (p) => (p.sharedWith || []).includes(buyerCompanyId)),
  };

  // ---------- reference data ----------
  benchmarks = { list: () => this._all('benchmarks'), save: (b) => this._put('benchmarks', { id: b.id || uid(), ...b }), remove: (id) => this._del('benchmarks', id) };
  factors = {
    list: async () => (await this._all('factors')).sort((a, b) => a.id.localeCompare(b.id)),
    get: (id) => this._get('factors', id),
    saveVersion: (v) => this._put('factors', v),
    getDefaultId: async () => ((await this._get('meta', 'factorDefault')) || {}).value,
    setDefaultId: (value) => this._put('meta', { id: 'factorDefault', value }),
  };
  hsn = { get: async () => (await this._get('hsn', 'current')) || null, save: (map) => this._put('hsn', { id: 'current', ...map }) };

  // ---------- buyer <-> supplier & team invites ----------
  invites = {
    create: async (companyId, opts = {}) => {
      const al = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a = crypto.getRandomValues(new Uint8Array(8));
      const code = [...a].map((x) => al[x % 32]).join('');
      const type = opts.type === 'team' ? 'team' : 'buyer';
      const role = type === 'team' ? (opts.role === 'owner' ? 'owner' : 'accountant') : null;
      return this._put('invites', { id: code, companyId, type, ...(role ? { role } : {}), createdAt: now(), used: false });
    },
    redeem: async (buyerCompanyId, code) => {
      const inv = await this._get('invites', (code || '').trim().toUpperCase());
      if (!inv || (inv.type && inv.type !== 'buyer')) throw new Error('Invite code not found.');
      if (inv.used) throw new Error('Invite code was already used.');
      const dup = (await this._where('links', (l) => l.buyerId === buyerCompanyId && l.supplierId === inv.companyId))[0];
      if (dup) throw new Error('This supplier is already linked.');
      inv.used = true; await this._put('invites', inv);
      return this._put('links', { id: uid(), buyerId: buyerCompanyId, supplierId: inv.companyId, linkedAt: now() });
    },
    redeemTeam: async (user, code) => {
      const inv = await this._get('invites', (code || '').trim().toUpperCase());
      if (!inv || inv.type !== 'team') throw new Error('Team invite code not found.');
      if (inv.used) throw new Error('Team invite code was already used.');
      const c = await this._get('companies', inv.companyId);
      if (!c) throw new Error('Company not found.');
      const role = inv.role === 'owner' ? 'owner' : 'accountant';
      const members = (c.members || []).filter((m) => m.uid !== user.id);
      members.push({ uid: user.id, role, email: user.email, name: user.name });
      c.members = members; await this._put('companies', c);
      inv.used = true; await this._put('invites', inv);
      await this.auth.updateProfile(user.id, { companyId: c.id, role });
      return { company: c, role };
    },
    listForCompany: (companyId) => this._where('invites', (i) => i.companyId === companyId),
    revoke: (code) => this._del('invites', code),
  };
  links = {
    forBuyer: (buyerId) => this._where('links', (l) => l.buyerId === buyerId),
    forSupplier: (supplierId) => this._where('links', (l) => l.supplierId === supplierId),
    remove: async (buyerIdOrLinkId, supplierId) => {
      if (supplierId) {
        const hit = (await this._where('links', (l) => l.buyerId === buyerIdOrLinkId && l.supplierId === supplierId))[0];
        if (hit) await this._del('links', hit.id);
      } else {
        await this._del('links', buyerIdOrLinkId);
      }
    },
  };

  async wipeAll() { for (const s of STORES) await this._clear(s); localStorage.removeItem('cl_session'); }
}

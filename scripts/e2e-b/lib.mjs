// Shared helpers for the e2e-b harness: emulator access, sign-in, HTTP clients for the shop and the admin console, and
// the result recorder. Plain Node ESM (fetch). Nothing here can reach the live project: the emulator hosts are forced.
import { scryptSync, randomBytes, createHmac } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { PROJECT, PORTS, SHOP_URL, ADMIN_URL, AUTH_URL, FS_HOST, SECRETS } from './env.mjs';

process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
process.env.FIREBASE_AUTH_EMULATOR_HOST = `127.0.0.1:${PORTS.auth}`;
process.env.GCLOUD_PROJECT = PROJECT;
for (const k of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_SERVICE_ACCOUNT_JSON']) delete process.env[k];

const here = path.dirname(fileURLToPath(import.meta.url));
export { SHOP_URL, ADMIN_URL, PROJECT };

const app = getApps()[0] ?? initializeApp({ projectId: PROJECT });
export const fs = getFirestore(app);
export const adminAuth = getAuth(app);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Results ---------------------------------------------------------------------------------------------------
// status: PASS | FAIL | SKIP. "FAIL" with gap:true means a gap named by the previous audit that this run confirmed.
export const results = [];
export function check(mod, id, name, ok, evidence = '', opts = {}) {
  const status = opts.skip ? 'SKIP' : opts.info ? 'INFO' : ok ? 'PASS' : 'FAIL';
  const r = { mod, id, name, status, evidence: String(evidence).slice(0, 600), ...(opts.gap ? { gap: true } : {}), ...(opts.note ? { note: opts.note } : {}) };
  results.push(r);
  console.log(`${status.padEnd(4)} ${id} ${name}${evidence ? '  | ' + String(evidence).slice(0, 160).replace(/\s+/g, ' ') : ''}`);
  return ok;
}
export function saveResults(file = 'results.json') {
  const dir = path.join(here, 'results');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, file), JSON.stringify(results, null, 2));
  // A Markdown table per module (also the base of docs/E2E-VERIFICATION-B-2026-12.md).
  const esc = (t) => String(t ?? '').replace(/\|/g, '/').replace(/\r?\n/g, ' ');
  const mods = [...new Set(results.map((r) => r.mod))];
  let md = '';
  for (const m of mods) {
    const rs = results.filter((r) => r.mod === m);
    const c = (st) => rs.filter((r) => r.status === st).length;
    md += `### ${m} (${c('PASS')} pass, ${c('FAIL')} fail, ${c('SKIP')} skipped, ${c('INFO')} info)\n\n| # | Check | Result | Evidence |\n|---|---|---|---|\n`;
    for (const r of rs) md += `| ${r.id} | ${esc(r.name)} | ${r.status}${r.gap ? ' (known gap)' : ''} | ${esc(r.evidence).slice(0, 230)} |\n`;
    md += '\n';
  }
  writeFileSync(path.join(dir, 'results.md'), md);
}

// ---- Firestore helpers -----------------------------------------------------------------------------------------
export async function clearAll() {
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
}
export const get = async (p) => { const s = await fs.doc(p).get(); return s.exists ? s.data() : null; };
export const col = async (c) => (await fs.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

// ---- Auth emulator ---------------------------------------------------------------------------------------------
const idt = (p, body) => fetch(`${AUTH_URL}/identitytoolkit.googleapis.com/v1/${p}?key=fake`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

export async function emailSignUp(email, password, { verified = true } = {}) {
  const r = await idt('accounts:signUp', { email, password, returnSecureToken: true });
  if (!r.idToken) throw new Error('signUp failed ' + JSON.stringify(r));
  if (verified) await adminAuth.updateUser(r.localId, { emailVerified: true });
  const s = await idt('accounts:signInWithPassword', { email, password, returnSecureToken: true });
  return { uid: r.localId, idToken: s.idToken, email };
}
export async function emailSignIn(email, password) {
  const s = await idt('accounts:signInWithPassword', { email, password, returnSecureToken: true });
  return s.idToken;
}
// A phone-verified customer: real sendVerificationCode + the emulator's code list + signInWithPhoneNumber.
export async function phoneSignUp(phone) {
  const sent = await idt('accounts:sendVerificationCode', { phoneNumber: phone, recaptchaToken: 'x' });
  const codes = await fetch(`${AUTH_URL}/emulator/v1/projects/${PROJECT}/verificationCodes`).then((r) => r.json());
  const code = codes.verificationCodes.filter((c) => c.phoneNumber === phone).pop().code;
  const r = await idt('accounts:signInWithPhoneNumber', { sessionInfo: sent.sessionInfo, code });
  if (!r.idToken) throw new Error('phone sign-in failed ' + JSON.stringify(r));
  return { uid: r.localId, idToken: r.idToken, phone };
}

// ---- HTTP ------------------------------------------------------------------------------------------------------
export async function http(base, method, url, { token, body, headers = {}, cookie } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}
export const shop = (method, url, o) => http(SHOP_URL, method, url, o);
export const vendorApi = (method, url, token, body) => http(SHOP_URL, method, `/api/vendor${url}`, { token, body });
export const shopApi = (method, url, token, body, headers) => http(SHOP_URL, method, `/api/shop${url}`, { token, body, headers });

// ---- Admin console ---------------------------------------------------------------------------------------------
export const hashPassword = (pw) => { const salt = randomBytes(16).toString('hex'); return `scrypt$${salt}$${scryptSync(pw, salt, 64).toString('hex')}`; };

export async function seedStaff(name, email, role, password, active = true) {
  const ref = fs.collection('staff').doc();
  await ref.set({ email, name, role, active, passwordHash: hashPassword(password), updatedAt: new Date().toISOString() });
  return ref.id;
}

// One signed-in staff member: keeps the session and step-up cookies.
export class Staff {
  constructor(name, email, role, password) { Object.assign(this, { name, email, role, password, cookies: {} }); }
  get cookie() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  _store(res) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i);
      const v = kv.slice(i + 1);
      if (v === '' || /Max-Age=0/i.test(c)) delete this.cookies[k]; else this.cookies[k] = v;
    }
  }
  async _post(url, body) {
    const res = await fetch(ADMIN_URL + url, { method: 'POST', headers: { 'content-type': 'application/json', cookie: this.cookie }, body: JSON.stringify(body) });
    this._store(res);
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ }
    return { status: res.status, json, text };
  }
  // Real sign-in. The console limits sign-ins to 20 per 15 minutes per address, so repeated harness runs fall back to a
  // session cookie signed with the same test SESSION_SECRET (the session format is the console's own); the first sign-in
  // of every run in m09 uses the real route.
  async login() {
    const r = await this._post('/api/auth/login', { email: this.email, password: this.password });
    if (r.status === 429) { this.forged = true; return this.forge(); }
    if (r.status !== 200) throw new Error('login ' + this.email + ' -> ' + r.status + ' ' + r.text);
    this.id = r.json.staff.id;
    return r;
  }
  async forge() {
    const snap = await fs.collection('staff').where('email', '==', this.email).limit(1).get();
    this.id = snap.docs[0].id;
    const payload = Buffer.from(JSON.stringify({ staffId: this.id, expiresAt: Date.now() + 8 * 3600e3, issuedAt: Date.now() })).toString('base64url');
    this.cookies.gv_staff = payload + '.' + createHmac('sha256', SECRETS.SESSION_SECRET).update('staff:' + payload).digest('base64url');
    return { status: 200 };
  }
  async stepUp() { const r = await this._post('/api/auth/confirm', { password: this.password }); if (r.status !== 200) throw new Error('stepup failed ' + r.text); return r; }
  // The rpc: returns { status, ok, result, error, code }
  async rpc(method, ...args) {
    let r = await this._post('/api/admin/rpc', { method, args });
    // Some modules (stock writes need the password re-entry) set autoStepUp: confirm the password once and repeat the call.
    if (this.autoStepUp && r.json?.code === 'STEP_UP_REQUIRED') { await this.stepUp(); r = await this._post('/api/admin/rpc', { method, args }); }
    return { status: r.status, ok: r.json?.ok === true, result: r.json?.result, error: r.json?.error, code: r.json?.code, raw: r.json };
  }
  async get(url) { const res = await fetch(ADMIN_URL + url, { headers: { cookie: this.cookie } }); const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ } return { status: res.status, json, text, headers: res.headers }; }
  async patch(url, body) { const res = await fetch(ADMIN_URL + url, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie: this.cookie }, body: JSON.stringify(body) }); const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ } return { status: res.status, json, text }; }
  async post(url, body) { return this._post(url, body); }
}

export const ROLE_IDS = ['super_admin', 'operations', 'vendor_manager', 'finance', 'support', 'inventory', 'delivery_manager', 'skin_ops', 'analyst', 'auditor', 'engineer'];
export const PASSWORD = 'E2e-b-Passw0rd!';

// Creates one staff member per role (unique names) and signs each in. Returns { role: Staff }.
export async function makeStaff(roles = ROLE_IDS) {
  const out = {};
  for (const role of roles) {
    const name = `E2E ${role.replace(/_/g, ' ')} Tester`;
    const email = `${role}@e2e-b.test`;
    await seedStaff(name, email, role, PASSWORD);
    out[role] = new Staff(name, email, role, PASSWORD);
    await out[role].login();
  }
  return out;
}

// Wait for a condition (polls), for caches that expire (vendor state cache is 30 s per instance).
export async function until(fn, ms = 8000, step = 400) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) return v; await sleep(step); } }

// The console keeps a read cache for up to 60 s (per instance). Any non-read call loads fresh data and re-primes it, so a
// harness that seeds Firestore directly calls this first. The call itself is refused ("Record not found") and only audited.
export const refresh = (staff) => staff.rpc('addOrderNote', 'GV-REFRESH', 'refresh', 'x');

// HTTP clients: the shop API (Bearer ID token), the Auth emulator (fake phone sign-in) and the admin rpc (staff cookie).
import { ADMIN_URL, AUTH_HOST, FS_HOST, PROJECT, SHOP_URL } from "./env.mjs";

export const ADMIN_BASE = "/admin2006/console";
let ipCounter = 10;
// Every request comes from a different made-up address, so the per-IP limits of the shop do not trip between unrelated checks.
export const freshIp = () => `10.20.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`;

async function readBody(res) {
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text: json ? "" : text.slice(0, 200), headers: res.headers };
}

// ---- Shop ----
export async function shop(method, path, { token, body, headers = {}, ip } = {}) {
  const res = await fetch(`${SHOP_URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "x-forwarded-for": ip || freshIp(),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  return readBody(res);
}

// ---- Auth emulator ----
const AUTH = `http://${AUTH_HOST}`;
const idt = `${AUTH}/identitytoolkit.googleapis.com/v1`;

async function authPost(pathAndQuery, body) {
  const res = await fetch(`${idt}/${pathAndQuery}key=fake-api-key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(`auth emulator ${pathAndQuery}: ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}

export async function anonymousSignIn() {
  const r = await authPost("accounts:signUp?", { returnSecureToken: true });
  return { idToken: r.idToken, uid: r.localId };
}

// Fakes phone sign-in: asks the emulator to "send" a code, reads it back from the emulator's own code list, and verifies it.
// Returns an ID token whose firebase.sign_in_provider is "phone", exactly what the shop checks.
export async function phoneSignIn(phoneE164) {
  const sent = await authPost("accounts:sendVerificationCode?", { phoneNumber: phoneE164, recaptchaToken: "e2e" });
  const list = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/verificationCodes`)).json();
  const entry = (list.verificationCodes || []).find((c) => c.sessionInfo === sent.sessionInfo);
  if (!entry) throw new Error("emulator did not list the verification code");
  const r = await authPost("accounts:signInWithPhoneNumber?", { sessionInfo: sent.sessionInfo, code: entry.code });
  return { idToken: r.idToken, uid: r.localId, phone: phoneE164 };
}

export async function clearEmulators() {
  await fetch(`http://${AUTH_HOST}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
  await fetch(`http://${FS_HOST}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}

// ---- Admin ----
export class AdminSession {
  constructor(label) {
    this.label = label;
    this.cookies = {};
  }
  cookieHeader() {
    return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ");
  }
  absorb(res) {
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair, ...attrs] = line.split(";");
      const idx = pair.indexOf("=");
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1);
      if (/max-age=0/i.test(attrs.join(";")) || v === "") delete this.cookies[k];
      else this.cookies[k] = v;
    }
  }
  async post(path, body) {
    const res = await fetch(`${ADMIN_URL}${ADMIN_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: this.cookieHeader(), "x-forwarded-for": freshIp() },
      body: JSON.stringify(body),
    });
    this.absorb(res);
    return readBody(res);
  }
  async get(path) {
    const res = await fetch(`${ADMIN_URL}${ADMIN_BASE}${path}`, { headers: { Cookie: this.cookieHeader() } });
    return readBody(res);
  }
  async login(email, password) {
    const r = await this.post("/api/auth/login", { email, password });
    if (r.status !== 200) throw new Error(`admin login failed for ${email}: ${r.status} ${JSON.stringify(r.json)}`);
    return r.json.staff;
  }
  async stepUp(password) {
    const r = await this.post("/api/auth/confirm", { password });
    if (r.status !== 200) throw new Error(`step-up failed: ${r.status} ${JSON.stringify(r.json)}`);
  }
  // Locks the step-up again (DELETE /api/auth/confirm), so a check starts without a recent password confirmation.
  async lock() {
    const res = await fetch(`${ADMIN_URL}${ADMIN_BASE}/api/auth/confirm`, { method: "DELETE", headers: { Cookie: this.cookieHeader() } });
    this.absorb(res);
  }
  // Raw rpc: returns { status, json }. The args are the service arguments (the server replaces the actor name).
  rpc(method, ...args) {
    return this.post("/api/admin/rpc", { method, args });
  }
  // An rpc that must succeed: returns the result.
  async ok(method, ...args) {
    const r = await this.rpc(method, ...args);
    if (r.status !== 200 || !r.json?.ok) throw new Error(`${method} -> ${r.status} ${JSON.stringify(r.json)}`.slice(0, 400));
    return r.json.result;
  }
  // Any non-read call reloads the server's store and re-caches it, so a read straight after sees what the shop wrote a moment
  // ago (otherwise the rpc can serve a read cache up to 60 seconds old). A note on a missing order does exactly that.
  async refresh() {
    await this.rpc("addOrderNote", "ORDER-DOES-NOT-EXIST", "e2e cache refresh", "x");
  }
}

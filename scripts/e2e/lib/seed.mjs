// Seeds the emulator: staff accounts (real scrypt hashes, signed in through the real login route) and customers.
import { scryptSync, randomBytes } from "node:crypto";
import { fsdb, verifyEmail } from "./fsdb.mjs";
import { AdminSession, phoneSignIn, shop } from "./clients.mjs";

export const STAFF_PASSWORD = "E2e-Password-12345";

// Same format as the admin's src/server/passwords.ts: scrypt$<salt>$<hash>.
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

export const STAFF = [
  { id: "stf-e2e-1", name: "E2E Super Admin", email: "super@e2e.test", role: "super_admin" },
  { id: "stf-e2e-2", name: "E2E Support Exec", email: "support@e2e.test", role: "support" },
  { id: "stf-e2e-3", name: "E2E Finance Mgr", email: "finance@e2e.test", role: "finance" },
  { id: "stf-e2e-4", name: "E2E Auditor", email: "auditor@e2e.test", role: "auditor" },
  { id: "stf-e2e-5", name: "E2E Operations", email: "ops@e2e.test", role: "operations" },
];

export async function seedStaff() {
  const db = fsdb();
  const hash = hashPassword(STAFF_PASSWORD);
  for (const s of STAFF) {
    await db.doc(`staff/${s.id}`).set({ ...s, active: true, invited: false, mfaRequired: false, sessionsRevokedAt: null, passwordHash: hash });
  }
}

export async function adminAs(email) {
  const s = new AdminSession(email);
  await s.login(email, STAFF_PASSWORD);
  return s;
}

const usedPhones = new Set();
// A fresh, valid Indian mobile number per call (starts with 9, ten digits).
export function newPhone() {
  for (;;) {
    const tail = String(Math.floor(Math.random() * 1e9)).padStart(9, "0");
    if (!usedPhones.has(tail)) {
      usedPhones.add(tail);
      return `+919${tail}`;
    }
  }
}

// Signs in with a fake phone and creates the account through the shop route, like the sign-in screens do.
export async function newCustomer() {
  const phone = newPhone();
  const who = await phoneSignIn(phone);
  const created = await shop("POST", "/api/shop/account/create", { token: who.idToken, body: {} });
  if (created.status !== 200) throw new Error(`account create failed: ${created.status} ${JSON.stringify(created.json)}`);
  return { ...who, phone };
}

export const ADDRESS = { name: "Asha Test", phone: "9876543210", fullAddress: "12 Test Street, Anna Nagar", city: "Chennai", pincode: "600040", area: "Anna Nagar", landmark: "Near park" };

// A published product through the admin's real route (staff cookie), so catalogue add is exercised too.
export async function addProductViaAdmin(admin, over = {}) {
  const body = { brandName: "E2E Brand", productName: "E2E Serum", category: "Serums", volume: "30 ml", brandPrice: 500, brandDiscount: 0, ...over };
  const r = await admin.post("/api/admin/products", body);
  if (r.status !== 200 || !r.json?.ok) throw new Error(`product add failed: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.id;
}

// A customer whose email is verified in the Auth emulator. The emulator treats a token issued in the same second as the update
// as stale, so the person signs in again (new token) a moment later, as a real app would after verifying.
export async function newVerifiedCustomer(email) {
  const c = await newCustomer();
  await verifyEmail(c.uid, email);
  await new Promise((r) => setTimeout(r, 1200));
  const again = await phoneSignIn(c.phone);
  return { ...c, ...again, phone: c.phone };
}

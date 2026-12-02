// Shared settings for the end-to-end harness. Everything points at LOCAL emulators only.
// The Firebase project id is a demo id ("demo-" prefix): firebase-admin refuses nothing, but no real project has that id.
import { generateKeyPairSync } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROJECT = "demo-glowvai-e2e-a";
// Ports can be moved with E2E_FS_PORT, E2E_AUTH_PORT, E2E_SHOP_PORT, E2E_ADMIN_PORT (several agents may share a machine).
export const FS_PORT = Number(process.env.E2E_FS_PORT || 8081);
export const AUTH_PORT = Number(process.env.E2E_AUTH_PORT || 9099);
export const FS_HOST = `127.0.0.1:${FS_PORT}`;
export const AUTH_HOST = `127.0.0.1:${AUTH_PORT}`;
export const SHOP_PORT = Number(process.env.E2E_SHOP_PORT || 3231);
export const ADMIN_PORT = Number(process.env.E2E_ADMIN_PORT || 3232);
export const SHOP_URL = `http://127.0.0.1:${SHOP_PORT}`;
export const ADMIN_URL = `http://127.0.0.1:${ADMIN_PORT}`;

const here = path.dirname(fileURLToPath(import.meta.url));
export const SHOP_DIR = path.resolve(here, "..", "..", "..");
// The admin worktree sits next to the shop one. Override with E2E_ADMIN_DIR.
export const ADMIN_DIR = process.env.E2E_ADMIN_DIR || path.resolve(SHOP_DIR, "..", "wt-e2e-a-admin");

// Test-only secrets, fixed so servers and scripts agree: nothing is read from, or copied from, any real environment file.
export const SESSION_SECRET = process.env.E2E_SESSION_SECRET || "e2e-session-secret-0123456789abcdef0123456789";
export const CRON_SECRET = "e2e-cron-secret-0123456789abcdef0123456789";
export const INTERNAL_API_SECRET = process.env.E2E_INTERNAL_SECRET || "e2e-internal-secret-0123456789abcdef0123456789";

// A throwaway service-account-shaped value (random key, demo project). The emulators ignore credentials; the SDK just needs
// a parseable key. It authorises nothing anywhere.
export function fakeServiceAccount() {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  return JSON.stringify({ type: "service_account", project_id: PROJECT, private_key_id: "e2e", private_key: privateKey, client_email: `e2e@${PROJECT}.iam.gserviceaccount.com`, client_id: "1" });
}

// Environment for a spawned server or script: real credentials removed, emulators set.
export function baseEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^(GOOGLE_APPLICATION_CREDENTIALS|FIREBASE_SERVICE_ACCOUNT_JSON|FIREBASE_TOKEN|GCLOUD_PROJECT|FIREBASE_CONFIG|RAZORPAY_.*|RESEND_API_KEY|EMAIL_PROXY_.*|SHEET.*)$/.test(k)) delete env[k];
  }
  return {
    ...env,
    FIRESTORE_EMULATOR_HOST: FS_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: AUTH_HOST,
    GCLOUD_PROJECT: PROJECT,
    FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_CONFIG: JSON.stringify({ projectId: PROJECT }),
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
    NEXT_PUBLIC_FIREBASE_API_KEY: "fake-api-key",
    SESSION_SECRET,
    INTERNAL_API_SECRET,
    NEXT_TELEMETRY_DISABLED: "1",
    ...extra,
  };
}

export function shopEnv(sa) {
  return baseEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: sa, NEXT_PUBLIC_SITE_URL: SHOP_URL, OTP_HMAC_SECRET: "e2e-otp-secret-e2e-otp-secret-12345", WALLET_TOPUP_ENABLED: "true", CRON_SECRET: CRON_SECRET, AFFILIATE_COOKIE_SECRET: "e2e-affiliate-cookie-secret-0123456789abcdef" });
}
export function adminEnv(sa) {
  return baseEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: sa, SHOP_INTERNAL_URL: SHOP_URL });
}

// Refuse to run if anything points at the real project.
export function assertLocalOnly() {
  const bad = ["glowvai-38bde"];
  const hay = JSON.stringify(baseEnv());
  for (const b of bad) if (hay.includes(b)) throw new Error(`Refusing to run: environment mentions ${b}`);
}

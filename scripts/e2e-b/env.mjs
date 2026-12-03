// Environment for the e2e-b harness. Everything points at LOCAL emulators and the demo project; nothing here can reach
// the live Firebase project. A throw-away service account (random RSA key, generated now, never written to disk) is used
// only so that firebase-admin can initialise; the emulators do not check it.
import { generateKeyPairSync, randomBytes } from 'node:crypto';

export const PROJECT = 'demo-glowvai-e2e-b';
// Ports can be moved with E2E_FS_PORT, E2E_AUTH_PORT, E2E_SHOP_PORT, E2E_ADMIN_PORT (several agents may share a machine).
export const PORTS = {
  firestore: Number(process.env.E2E_FS_PORT || 8082),
  auth: Number(process.env.E2E_AUTH_PORT || 9199),
  shop: Number(process.env.E2E_SHOP_PORT || 3241),
  admin: Number(process.env.E2E_ADMIN_PORT || 3242),
  hub: Number(process.env.E2E_HUB_PORT || 4411),
  logging: Number(process.env.E2E_LOG_PORT || 4511),
};
export const SHOP_URL = `http://127.0.0.1:${PORTS.shop}`;
export const ADMIN_URL = `http://127.0.0.1:${PORTS.admin}`;
export const AUTH_URL = `http://127.0.0.1:${PORTS.auth}`;
export const FS_HOST = `127.0.0.1:${PORTS.firestore}`;

export const SECRETS = {
  SESSION_SECRET: 'e2e-b-session-secret-0123456789abcdef',
  RIDER_SESSION_SECRET: 'e2e-b-rider-secret-0123456789abcdef',
  PREVIEW_SECRET: 'e2e-b-preview-secret-0123456789abcdef',
};

export function fakeServiceAccount() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
  return JSON.stringify({
    type: 'service_account',
    project_id: PROJECT,
    private_key_id: randomBytes(8).toString('hex'),
    private_key: privateKey,
    client_email: `e2e@${PROJECT}.iam.gserviceaccount.com`,
    client_id: '1',
    token_uri: 'https://oauth2.googleapis.com/token',
  });
}

// The environment for the emulators, the shop and the admin. Any real credential in the parent shell is removed.
export function childEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of ['GOOGLE_APPLICATION_CREDENTIALS', 'FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_CONFIG', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT']) delete env[k];
  return {
    ...env,
    FIRESTORE_EMULATOR_HOST: FS_HOST,
    FIREBASE_AUTH_EMULATOR_HOST: `127.0.0.1:${PORTS.auth}`,
    GCLOUD_PROJECT: PROJECT,
    GOOGLE_CLOUD_PROJECT: PROJECT,
    FIREBASE_PROJECT_ID: PROJECT,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
    NEXT_PUBLIC_FIREBASE_API_KEY: 'fake-api-key',
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
    NEXT_PUBLIC_REQUIRE_PHONE_SIGN_IN: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    // Short caches so a changed area or maintenance flag shows at once in the checks (production: 30 s and 10 s).
    SERVICE_AREA_CACHE_MS: '300',
    MAINTENANCE_CACHE_MS: '300',
    // The admin Inventory snapshot (production: 60 s) is short here so vendor-side stock changes show at once.
    STOCK_SNAPSHOT_TTL_MS: '300',
    // Signed admin -> shop calls (failed-delivery resolve, refunds, notify): the same test secret on both sides, local shop only.
    INTERNAL_API_SECRET: 'e2e-internal-secret-0123456789abcdef0123456789',
    SHOP_INTERNAL_URL: `http://127.0.0.1:${PORTS.shop}`,
    ...SECRETS,
    ...extra,
  };
}

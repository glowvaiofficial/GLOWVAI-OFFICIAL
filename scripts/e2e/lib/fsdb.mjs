// Direct Firestore access to the EMULATOR (firebase-admin picks FIRESTORE_EMULATOR_HOST). Used to seed data and to read the
// resulting documents as evidence.
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { AUTH_HOST, FS_HOST, PROJECT } from "./env.mjs";

export function fsdb() {
  process.env.FIRESTORE_EMULATOR_HOST = FS_HOST;
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const app = getApps().find((a) => a.name === "e2e") ?? initializeApp({ projectId: PROJECT }, "e2e");
  return getFirestore(app);
}
export const doc = async (path) => {
  const s = await fsdb().doc(path).get();
  return s.exists ? s.data() : null;
};
export const col = async (name, limit = 200) => (await fsdb().collection(name).limit(limit).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

// Marks the customer's email as verified in the Auth EMULATOR (the affiliate programme accepts a verified email).
export async function verifyEmail(uid, email) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_HOST;
  fsdb();
  const app = getApps().find((a) => a.name === "e2e");
  await getAuth(app).updateUser(uid, { email, emailVerified: true });
}

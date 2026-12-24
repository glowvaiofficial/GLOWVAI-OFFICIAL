// Who is told about problems: admin_config/opsAlerts { uids: [...] }, customer accounts of GlowVai staff, set by the team.
// Nobody is told while it is empty.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";

const MAX_PEOPLE = 5;

export async function staffToTell(store: Firestore): Promise<string[]> {
  const listed: unknown = (await store.collection("admin_config").doc("opsAlerts").get()).data()?.uids;
  return (Array.isArray(listed) ? listed : []).filter((u): u is string => typeof u === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(u)).slice(0, MAX_PEOPLE);
}

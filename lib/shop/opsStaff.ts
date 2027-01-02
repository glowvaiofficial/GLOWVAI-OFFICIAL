// Who is told about problems: admin_config/opsAlerts { uids: [...] }, customer accounts of GlowVai staff, set by the team.
// Nobody is told while it is empty. `byAlert` (Settings > Alerts) narrows one kind of alert to some of them; a kind that is not
// listed there goes to everybody.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";

const MAX_PEOPLE = 5;

export async function staffToTell(store: Firestore, kind?: string): Promise<string[]> {
  const d = (await store.collection("admin_config").doc("opsAlerts").get()).data();
  const listed: unknown = d?.uids;
  const everybody = (Array.isArray(listed) ? listed : []).filter((u): u is string => typeof u === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(u)).slice(0, MAX_PEOPLE);
  const chosen: unknown = kind ? (d?.byAlert as Record<string, unknown> | undefined)?.[kind] : undefined;
  return Array.isArray(chosen) ? everybody.filter((u) => chosen.includes(u)) : everybody;
}

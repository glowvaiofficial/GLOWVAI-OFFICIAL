import { db } from "@/lib/shop/server";
import { MAX_ENTRIES_KEPT, MAX_ENTRIES_RETURNED, expireAtFor, type HistoryEntry } from "@/lib/shop/scanHistory";

const col = (uid: string) => db().collection("users").doc(uid).collection("scanHistory");

export async function saveEntry(uid: string, entry: HistoryEntry): Promise<void> {
  const c = col(uid);
  await c.doc(entry.scanId).set({ ...entry, expireAt: new Date(expireAtFor(entry.savedAt)) });
  // Keep the newest MAX_ENTRIES_KEPT only.
  const extra = await c.orderBy("savedAt", "desc").offset(MAX_ENTRIES_KEPT).limit(50).get();
  if (!extra.empty) await Promise.all(extra.docs.map((d) => d.ref.delete()));
}

export async function listEntries(uid: string): Promise<HistoryEntry[]> {
  const snap = await col(uid).orderBy("savedAt", "desc").limit(MAX_ENTRIES_RETURNED).get();
  return snap.docs.map((d) => {
    const x = d.data();
    return { scanId: x.scanId, savedAt: x.savedAt, skinScore: x.skinScore ?? null, skinType: x.skinType, concerns: x.concerns ?? [] };
  });
}

export async function deleteAll(uid: string): Promise<number> {
  const snap = await col(uid).get();
  await Promise.all(snap.docs.map((d) => d.ref.delete()));
  return snap.size;
}

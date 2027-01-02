// live/shop: when prices, stock or settings were last saved. Open apps listen to this one public document (times only) and ask
// for what changed, so a change shows within seconds without the apps asking all the time. The admin panel writes the same
// document (src/server/live.ts there).
import type { Firestore } from "firebase-admin/firestore";

export type LiveTopic = "catalogAt" | "stockAt" | "settingsAt";

/** Never throws: the change itself is already saved, and the apps also ask on their own every minute. */
export async function touchLive(store: Firestore, topic: LiveTopic, now = Date.now()): Promise<void> {
  try {
    await store.collection("live").doc("shop").set({ [topic]: now }, { merge: true });
  } catch (err) {
    console.error("[live] not told", String((err as { code?: unknown })?.code ?? "unknown"));
  }
}

/** The moment a phone says it was told about, or 0. Never in the future, so it cannot switch a cache off for good. */
export const toldAt = (raw: unknown, now: number): number => {
  const n = typeof raw === "string" ? (/^\d{13}$/.test(raw) ? Number(raw) : NaN) : Number(raw);
  return Number.isInteger(n) && n > 0 ? Math.min(n, now) : 0;
};

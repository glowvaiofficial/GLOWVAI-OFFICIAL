import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { cleanBillRules, type BillRules } from "./bill";

const CACHE_MS = 5_000;
let cache: { at: number; value: BillRules } | null = null;

/** The owner's bill rules, at most 5 seconds old (`fresh`: read now, for an order). When they cannot be read, the last known ones, else the defaults. */
export async function readBillRules(store: Firestore, now = Date.now(), fresh = false): Promise<BillRules> {
  if (!fresh && cache && now >= cache.at && now - cache.at < CACHE_MS) return cache.value;
  try {
    const snap = await store.collection("admin_config").doc("billRules").get();
    cache = { at: now, value: cleanBillRules(snap.exists ? (snap.data() as Record<string, unknown>) : null) };
    return cache.value;
  } catch {
    console.error("[bill] rules not read");
    return cache?.value ?? cleanBillRules(null);
  }
}

export function resetBillRulesCacheForTests(): void {
  cache = null;
}

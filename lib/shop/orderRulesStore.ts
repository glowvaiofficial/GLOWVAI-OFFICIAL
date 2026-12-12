import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { cleanOrderRules, DEFAULT_ORDER_RULES, type OrderRules } from "./orderRules";

let cache: { at: number; value: OrderRules } | null = null;

/** The order rules from the admin document, cached for 30 s. An unreadable document means no rules (all 0): never blocks an order. */
export async function readOrderRules(store: Firestore, now = Date.now()): Promise<OrderRules> {
  if (cache && now - cache.at < 30_000) return cache.value;
  let value = DEFAULT_ORDER_RULES;
  try {
    const snap = await store.collection("admin_config").doc("orderRules").get();
    value = cleanOrderRules(snap.exists ? (snap.data() as Record<string, unknown>) : null);
  } catch {
    // Keep the safe defaults.
  }
  cache = { at: now, value };
  return value;
}

export function resetOrderRulesCacheForTests(): void {
  cache = null;
}

// One settings document, read at most every 10 seconds per server instance. Unreadable: the defaults.
import type { Firestore } from "firebase-admin/firestore";
import { cleanDeliveryRules, type DeliveryRules } from "./rules";

const TTL_MS = 10_000;
const cache = new WeakMap<Firestore, { at: number; value: DeliveryRules }>();

export async function readDeliveryRules(store: Firestore, now = Date.now()): Promise<DeliveryRules> {
  const hit = cache.get(store);
  if (hit && now - hit.at >= 0 && now - hit.at < TTL_MS) return hit.value;
  let value = cleanDeliveryRules(null);
  try {
    const snap = await store.collection("admin_config").doc("deliveryRules").get();
    value = cleanDeliveryRules(snap.exists ? snap.data() : null);
  } catch {
    // The defaults.
  }
  cache.set(store, { at: now, value });
  return value;
}

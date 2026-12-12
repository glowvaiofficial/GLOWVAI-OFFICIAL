import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { cleanVendorRouting, DEFAULT_VENDOR_ROUTING, type VendorRouting } from "./offerWindow";

let cache: { at: number; value: VendorRouting } | null = null;

/** The vendor response-time setting, cached for 30 s. An unreadable document means the default (5 minutes). Never throws. */
export async function readVendorRouting(store: Firestore, now = Date.now()): Promise<VendorRouting> {
  if (cache && now - cache.at < 30_000) return cache.value;
  let value = DEFAULT_VENDOR_ROUTING;
  try {
    const snap = await store.collection("admin_config").doc("vendorRouting").get();
    value = cleanVendorRouting(snap.exists ? snap.data() : null);
  } catch {
    // keep the default
  }
  cache = { at: now, value };
  return value;
}

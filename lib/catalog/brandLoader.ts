// Firestore loaders for the brand lists. Kept apart from the pure brandMaster module.
import type { Firestore } from "firebase-admin/firestore";
import { isAttachable } from "./types";
import { approvedBrandNames, BRAND_COLLECTION } from "./brandMaster";
import { LIVE_STATUSES } from "./liveStatus";

export const BRAND_READ_LIMIT = 1000;

/** Raw brand values of published, attachable products (at most BRAND_READ_LIMIT reads). */
export async function loadPublishedBrandValues(store: Firestore): Promise<unknown[]> {
  const snap = await store.collection("products").where("status", "in", [...LIVE_STATUSES]).select("brandName", "brand", "approvalStatus", "status").limit(BRAND_READ_LIMIT).get();
  return snap.docs.filter((d) => isAttachable(d.data())).map((d) => d.get("brandName") || d.get("brand"));
}

/** Names of APPROVED catalogBrands docs (status filter on the server, at most BRAND_READ_LIMIT reads). */
export async function loadApprovedBrandNames(store: Firestore): Promise<string[]> {
  const snap = await store.collection(BRAND_COLLECTION).where("status", "==", "APPROVED").select("name", "status").limit(BRAND_READ_LIMIT).get();
  return approvedBrandNames(snap.docs.map((d) => d.data()));
}

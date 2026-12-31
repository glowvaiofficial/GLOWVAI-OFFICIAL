import "server-only";
import { db } from "@/lib/shop/server";
import { activityId, type ActivityEntry } from "./activityRules";
import { applicationIdFor } from "./state";

/** Keeps the store's own changes for the admin's timeline. A failed note never fails the change itself. */
export async function noteVendorActivity(uid: string, entries: ActivityEntry[], now: number): Promise<void> {
  if (!entries.length) return;
  try {
    const batch = db().batch();
    const vendorId = applicationIdFor(uid);
    for (const e of entries) batch.set(db().collection("vendorActivity").doc(activityId(vendorId, now, e.kind)), { ...e, vendorId, at: now });
    await batch.commit();
  } catch (e) {
    console.warn("[vendor-activity] not recorded", e instanceof Error ? e.name : "");
  }
}

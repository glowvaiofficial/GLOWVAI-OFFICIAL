import "server-only";
import { db } from "@/lib/shop/server";
import type { ActivityEntry } from "./activityRules";
import { applicationIdFor } from "./state";

/** Keeps the store's own changes for the admin's timeline. A failed note never fails the change itself. */
export async function noteVendorActivity(uid: string, entries: ActivityEntry[], now: number): Promise<void> {
  if (!entries.length) return;
  try {
    const batch = db().batch();
    for (const e of entries) batch.set(db().collection("vendorActivity").doc(), { ...e, vendorId: applicationIdFor(uid), at: now });
    await batch.commit();
  } catch (e) {
    console.warn("[vendor-activity] not recorded", e instanceof Error ? e.name : "");
  }
}

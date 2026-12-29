// Tells everybody after GlowVai staff cancelled an order in the admin console: the customer, the store that had accepted it
// and the rider who had it. The admin has already written the cancellation (status, stock, coins); this only sends messages
// and closes the open alerts of the order. Once per order: the first call stamps staffCancelNotifiedAt.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { notifyOrderEventById } from "./orderEvents";
import { notifyRiderOfOrder, notifyStoreOfOrder } from "./roleNotify";
import { closeIncidents } from "./watch";

type Doc = Record<string, unknown>;
const STAFF = new Set(["glowvai", "glowvai_staff", "admin"]);

/** True for an order that staff cancelled and nobody was told about yet. */
export const shouldAnnounce = (order: Doc | null | undefined): boolean =>
  order?.status === "CANCELLED" && STAFF.has(String(order.cancelledBy ?? "").toLowerCase()) && !order.staffCancelNotifiedAt;

export async function announceStaffCancel(store: Firestore, orderId: string, now = Date.now()): Promise<boolean> {
  const ref = store.collection("orders").doc(orderId);
  const claimed = await store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!shouldAnnounce(snap.data() as Doc | undefined)) return false;
    tx.update(ref, { staffCancelNotifiedAt: now });
    return true;
  });
  if (!claimed) return false;
  // None of these throws: one failed push must not stop the others.
  await Promise.all([notifyOrderEventById(orderId, "cancelled"), notifyStoreOfOrder(orderId, "staff_cancelled"), notifyRiderOfOrder(orderId, "cancelled"), closeIncidents(store, orderId, now)]);
  return true;
}

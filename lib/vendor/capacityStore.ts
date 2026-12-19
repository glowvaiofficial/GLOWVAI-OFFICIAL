import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { ACTIVE_ORDER_STATUSES } from "./capacity";

/** Active orders per store (one aggregate count query each, only run when the limit is on). A failed count reads as 0: never blocks a store. */
export async function countActiveOrders(store: Firestore, uids: readonly string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  await Promise.all(
    uids.map(async (uid) => {
      try {
        const snap = await store.collection("orders").where("vendorUid", "==", uid).where("status", "in", [...ACTIVE_ORDER_STATUSES]).count().get();
        out[uid] = snap.data().count;
      } catch {
        out[uid] = 0;
      }
    }),
  );
  return out;
}

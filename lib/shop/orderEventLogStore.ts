import "server-only";
import { db } from "./server";
import { buildRecord, EVENT_LOG, eventIdOf } from "./orderEventLog";
import { runAfter } from "./timing";

/**
 * Writes the log record for an order event (see orderEventLog.ts). Runs after the answer has gone back, in one transaction
 * with the order's head (the last state logged), and never throws: the log can never fail or slow an order. A move the state
 * machine does not allow is recorded with legal=false and also copied to orderGuardViolations for review. Nothing is blocked.
 */
export async function logOrderEvent(orderId: string, event: string, actor = "System", at = Date.now()): Promise<void> {
  const meta = EVENT_LOG[event];
  if (!meta || !orderId) return;
  await runAfter(`order log ${event}`, async () => {
    const store = db();
    const headRef = store.collection("orderEventHeads").doc(orderId);
    const evRef = store.collection("orderEvents").doc(eventIdOf(orderId, meta.type));
    const orderRef = store.collection("orders").doc(orderId);
    await store.runTransaction(async (tx) => {
      const [headSnap, evSnap, orderSnap] = await Promise.all([tx.get(headRef), tx.get(evRef), tx.get(orderRef)]);
      if (evSnap.exists) return; // already logged
      const head = typeof headSnap.data()?.state === "string" ? (headSnap.data()!.state as string) : null;
      const od = (orderSnap.data() ?? {}) as Record<string, unknown>;
      const str = (v: unknown) => (typeof v === "string" && v ? v : null);
      const record = buildRecord(orderId, meta.type, meta.to, head, actor, at, { customerId: str(od.userId), vendorId: str(od.vendorUid), partnerId: str(od.deliveryPartnerId) });
      tx.set(evRef, record);
      if (meta.to) tx.set(headRef, { state: meta.to, at }, { merge: true });
      if (!record.legal) tx.set(store.collection("orderGuardViolations").doc(eventIdOf(orderId, meta.type)), { ...record, seenAt: at });
    });
  });
}

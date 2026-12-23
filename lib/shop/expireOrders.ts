// An order no store accepted in time is closed for the customer: cash-on-delivery orders are cancelled by the system, the
// stock and coins they held go back, and the customer is told. Online-paid orders are left for the customer or staff (a
// refund is involved). Runs from the vendor order list (every poll, throttled) and the customer's own tracking read, so no
// scheduler is needed. Every step is idempotent: a second run finds the order already cancelled and does nothing.
import { logOrderEvent } from "./orderEventLogStore";
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { planRelease } from "./platformStock";
import { readProductStock, writeStockChanges } from "./platformStockTx";
import { firestoreRepo, wrapTx } from "./growth/firestoreRepo";
import { releaseCoinsTx } from "./pendingPayment";
import { planVariantRelease, reservedProductIds } from "./variants";
import { writeVariantStockChanges } from "./variantStockTx";
import { notifyCustomer } from "./notify";
import { invalidateOrdersCache } from "./ordersCache";
import { isExpiredUnaccepted } from "./expireRules";
import { repeatOfferRings } from "@/lib/vendor/notify";

type Doc = Record<string, unknown>;

export async function expireUnacceptedOrder(store: Firestore, orderId: string, now = Date.now()): Promise<boolean> {
  const ref = store.collection("orders").doc(orderId);
  const overlayRef = store.collection("admin_orders").doc(orderId);
  const repo = firestoreRepo(store);
  let uid = "";
  try {
    const done = await store.runTransaction(async (tx) => {
      const [snap, overlay] = await Promise.all([tx.get(ref), tx.get(overlayRef)]);
      const o = snap.data();
      if (!snap.exists || !o || !isExpiredUnaccepted(o, now)) return false;
      const fulfilment = String(overlay.data()?.fulfilment ?? "");
      if (fulfilment && fulfilment !== "CREATED") return false;
      uid = String(o.userId ?? "");

      const reservation = (o.stockReservation ?? null) as { releasedAt?: unknown } | null;
      const platformStock = await readProductStock(tx, store, reservedProductIds(reservation));
      const platformChanges = planRelease(reservation, platformStock);
      const variantChanges = planVariantRelease(reservation, platformStock);
      const coins = await releaseCoinsTx(wrapTx(tx, store), (path: string) => repo.ref(path), o, {
        uid,
        orderId,
        reason: `Coins returned for cancelled order ${orderId}`,
        actor: "system",
        now,
      });
      writeStockChanges(tx, store, platformChanges, now);
      writeVariantStockChanges(tx, store, variantChanges, now);
      coins.commit();
      const reason = "No store accepted in time";
      tx.update(ref, {
        status: "CANCELLED",
        cancellationReason: reason,
        cancelledBy: "system",
        updatedAt: now,
        ...(reservation ? { "stockReservation.releasedAt": now } : {}),
        ...coins.patch,
        events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: "System", event: `Order cancelled: ${reason}` }],
      });
      return true;
    });
    if (done && uid) {
      invalidateOrdersCache(uid);
      await notifyCustomer(uid, { type: "no_store_available", relatedId: orderId });
      await logOrderEvent(orderId, "cancelled", "System");
    }
    return done;
  } catch (err) {
    console.error("[expire-order] failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return false;
  }
}

let lastSweep = 0;
const SWEEP_GAP_MS = 30_000;

/** Closes every expired, unaccepted cash-on-delivery order and rings the stores again for the ones still waiting (at most once per 30 s per server instance). Never throws. */
export async function sweepExpiredOrders(store: Firestore, now = Date.now()): Promise<number> {
  if (now - lastSweep < SWEEP_GAP_MS) return 0;
  lastSweep = now;
  try {
    const snap = await store.collection("orders").where("status", "==", "PLACED").limit(100).get();
    let closed = 0;
    for (const d of snap.docs) {
      if (isExpiredUnaccepted(d.data() as Doc, now) && (await expireUnacceptedOrder(store, d.id, now))) closed += 1;
    }
    await repeatOfferRings(store, snap.docs.map((d) => ({ id: d.id, order: d.data() as Doc })));
    return closed;
  } catch {
    return 0;
  }
}

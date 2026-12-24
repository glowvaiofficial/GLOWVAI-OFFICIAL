// An order no store accepted in time is closed for the customer: the order is cancelled by the system, the stock and
// coins it held go back, and the customer is told. An order paid online is also refunded in full (lib/shop/latePayment.ts:
// never twice, retried by the daily cron, flagged for staff when Razorpay refuses). Runs from app/api/shop/internal/close-unaccepted a second after the offer ends. The vendor order list,
// the availability check (both throttled), the customer's own tracking read and the daily cron are the backstops.
// Every step is idempotent: a second run finds the order already cancelled and does nothing.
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
import { isExpiredUnaccepted, isPaidOnline } from "./expireRules";
import { noStoreRefundPatch } from "./latePayment";
import { customerPaymentStatus } from "./orderPayment";
import { refundLatePaymentLive } from "./pendingOrders";
import { offerStartOf } from "@/lib/vendor/offerWindow";
import { notifyOfferPool, repeatOfferRings } from "@/lib/vendor/notify";
import { releaseNightOrders } from "./nightOrders";

type Doc = Record<string, unknown>;

export async function expireUnacceptedOrder(store: Firestore, orderId: string, now = Date.now(), refund: typeof refundLatePaymentLive = refundLatePaymentLive): Promise<boolean> {
  const ref = store.collection("orders").doc(orderId);
  const overlayRef = store.collection("admin_orders").doc(orderId);
  const repo = firestoreRepo(store);
  let uid = "";
  let refundPaymentId = "";
  try {
    const done = await store.runTransaction(async (tx) => {
      const [snap, overlay] = await Promise.all([tx.get(ref), tx.get(overlayRef)]);
      const o = snap.data();
      if (!snap.exists || !o || !isExpiredUnaccepted(o, now)) return false;
      const fulfilment = String(overlay.data()?.fulfilment ?? "");
      if (fulfilment && fulfilment !== "CREATED") return false;
      const paid = isPaidOnline(o);
      // Staff already recorded a refund for it by hand: left to them.
      if (paid && customerPaymentStatus("PAID", overlay.data()) !== "PAID") return false;
      refundPaymentId = paid ? String(o.payment.paymentId) : "";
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
        ...(paid ? noStoreRefundPatch(refundPaymentId, now) : {}),
        events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: "System", event: `Order cancelled: ${reason}${paid ? ". The payment is being refunded in full." : ""}` }],
      });
      return true;
    });
    // Never throws; a refund Razorpay does not confirm flags the order for staff.
    if (done && refundPaymentId) await refund(store, orderId, refundPaymentId);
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
const SWEEP_LIMIT = 100;

type PlacedRow = { id: string; order: Doc };

// Oldest first. When the page is full, cash orders are also read on their own, so orders that are never closed here
// (subscriptions) cannot hide them. Two equality filters need no composite index.
async function readPlaced(store: Firestore): Promise<PlacedRow[]> {
  const placed = store.collection("orders").where("status", "==", "PLACED");
  const rows = new Map<string, Doc>();
  const snap = await placed.limit(SWEEP_LIMIT).get();
  for (const d of snap.docs) rows.set(d.id, d.data() as Doc);
  if (snap.size === SWEEP_LIMIT) {
    try {
      const cash = await placed.where("payment.method", "==", "COD").limit(SWEEP_LIMIT).get();
      for (const d of cash.docs) rows.set(d.id, d.data() as Doc);
    } catch (err) {
      console.error("[expire-order] cash order read failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  }
  return [...rows].map(([id, order]) => ({ id, order })).sort((a, b) => offerStartOf(a.order) - offerStartOf(b.order));
}

/** Closes every expired, unaccepted order and rings the stores again for the ones still waiting (at most once per 30 s per server instance). Never throws. */
export async function sweepExpiredOrders(store: Firestore, now = Date.now()): Promise<number> {
  if (now - lastSweep < SWEEP_GAP_MS) return 0;
  lastSweep = now;
  try {
    const placed = await readPlaced(store);
    let closed = 0;
    for (const p of placed) {
      if (isExpiredUnaccepted(p.order, now) && (await expireUnacceptedOrder(store, p.id, now))) closed += 1;
    }
    await releaseNightOrders(store, placed, now, { ringPool: notifyOfferPool });
    await repeatOfferRings(store, placed);
    return closed;
  } catch {
    return 0;
  }
}

/** Opening time: rings the stores for the orders placed overnight. Not throttled, unlike the sweep. */
export async function openShop(store: Firestore, now = Date.now()): Promise<number> {
  return releaseNightOrders(store, await readPlaced(store), now, { ringPool: notifyOfferPool });
}

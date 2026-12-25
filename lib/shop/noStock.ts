// An order that no store can supply (owner decision, 25 Dec 2026): a store said it does not have the item, and no other store
// for the customer's pincode has it either. Only then does the system cancel: the stock and coins go back, the customer is told,
// and an online payment is refunded in full (lib/shop/latePayment.ts). A store that is switched off, busy or silent but has the
// item keeps the order waiting. When anything cannot be read, the order waits too. Safe to run twice.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { orderPincode, isUnassigned, saidNoStock } from "@/lib/vendor/orders";
import { ordersWithStock } from "@/lib/vendor/offerStock";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { firestoreRepo, wrapTx } from "./growth/firestoreRepo";
import { autoRefundPatch, refundablePaymentId } from "./latePayment";
import { notifyCustomer } from "./notify";
import { logOrderEvent } from "./orderEventLogStore";
import { invalidateOrdersCache } from "./ordersCache";
import { refundLatePaymentLive } from "./pendingOrders";
import { isUnpaidPending, releaseCoinsTx } from "./pendingPayment";
import { releaseStockTx } from "./platformStockTx";
import { closeIncidents, raise } from "./watch";

type Doc = Record<string, unknown>;

/** More stores than this for one pincode are not checked one by one: the order waits. */
const STORES_MAX = 100;
export const NO_STOCK_REASON = "The item is out of stock at the stores near you";

/** May the system end this order, going by the order alone. */
function mayEnd(order: Doc | undefined, now: number): order is Doc {
  if (!order || order.status !== "PLACED" || !isUnassigned(order) || isUnpaidPending(order) || order.subscriptionId) return false;
  const d = (order.dispatch ?? {}) as Doc;
  if (d.targetVendorUid && Number(d.targetUntil) > now) return false; // staff chose a store and it still has time
  return saidNoStock(order).length > 0;
}

async function anotherStoreHasIt(store: Firestore, order: Doc): Promise<boolean> {
  const pincode = orderPincode(order);
  if (!pincode) return true;
  const apps = await store.collection("vendorApplications").where("servicePincodes", "array-contains", pincode).limit(STORES_MAX).get();
  if (apps.size >= STORES_MAX) return true;
  const no = saidNoStock(order);
  const others = apps.docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => d.id.slice(5)).filter((uid) => !no.includes(uid));
  const has = await Promise.all(
    others.map(async (uid) => {
      const vendor = operatorOf(await loadVendor(uid, { fresh: true }));
      if (!vendor.canOperate || (vendor.areaPincodes && !vendor.areaPincodes.includes(pincode))) return false;
      return (await ordersWithStock(uid, [{ order, item: uid }])).length === 1;
    }),
  );
  return has.includes(true);
}

/** Cancels the order when nobody can supply it. True when it did. Never throws. */
export async function cancelIfNobodyHasIt(store: Firestore, orderId: string, now = Date.now(), refund: typeof refundLatePaymentLive = refundLatePaymentLive): Promise<boolean> {
  try {
    const ref = store.collection("orders").doc(orderId);
    const first = (await ref.get()).data() as Doc | undefined;
    if (!mayEnd(first, now) || (await anotherStoreHasIt(store, first))) return false;

    const repo = firestoreRepo(store);
    let uid = "";
    let paymentId = "";
    const done = await store.runTransaction(async (tx) => {
      const [snap, overlay] = await tx.getAll(ref, store.collection("admin_orders").doc(orderId));
      const o = snap.data() as Doc | undefined;
      const fulfilment = String(overlay.data()?.fulfilment ?? "");
      if (!mayEnd(o, now) || (fulfilment && fulfilment !== "CREATED")) return false; // a store or staff took it meanwhile
      uid = String(o.userId ?? "");
      paymentId = refundablePaymentId(o, overlay.data());
      const paid = String(((o.payment ?? {}) as Doc).status ?? "") === "PAID" && Number(((o.pricing ?? {}) as Doc).grandTotal) > 0;
      const coins = await releaseCoinsTx(wrapTx(tx, store), (path: string) => repo.ref(path), o, { uid, orderId, reason: `Coins returned for cancelled order ${orderId}`, actor: "system", now });
      const stock = await releaseStockTx(tx, store, o.stockReservation, now);
      coins.commit();
      tx.update(ref, {
        status: "CANCELLED",
        cancellationReason: NO_STOCK_REASON,
        cancelledBy: "system",
        updatedAt: now,
        ...stock.patch,
        ...coins.patch,
        ...(paymentId ? autoRefundPatch(paymentId, "no_stock", now) : paid ? { refundRequested: { at: now, reason: NO_STOCK_REASON, source: "no_stock" } } : {}),
        events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: "System", event: `Order cancelled: no store near the customer has the item${paymentId ? ". The payment is being refunded in full." : ""}` }],
      });
      return true;
    });
    if (!done) return false;
    // Never throws; a refund Razorpay does not confirm flags the order for staff.
    if (paymentId) await refund(store, orderId, paymentId);
    if (uid) {
      invalidateOrdersCache(uid);
      await notifyCustomer(uid, { type: "no_store_available", relatedId: orderId });
    }
    await logOrderEvent(orderId, "cancelled", "System");
    await closeIncidents(store, orderId);
    await raise(store, {
      kind: "CANCELLED_NO_STOCK", side: "ORDER", orderId, partyId: orderId, partyName: "",
      detail: `Every store for this pincode is out of the item. The customer was told${paymentId ? " and the payment is being refunded" : ""}. Restock it or hide the product.`,
    });
    return true;
  } catch (err) {
    console.error("[no-stock] not checked, the order waits", (err as { code?: string })?.code ?? "UNKNOWN");
    return false;
  }
}

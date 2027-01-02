// The payment for items added to an order that is already paid online.
//
// orderAddOns/{orderId__requestId}: { uid, orderId, requestId, lines, paise, razorpayOrderId, paymentId, status, createdAt, updatedAt }
//   PENDING_PAYMENT  the customer was asked to pay; the order is unchanged
//   APPLIED          paid, and the items are in the order (written in the same transaction as the order)
//   REFUND_DUE       paid, but the items could not be added any more (packed, sold out, price changed). The order says so to
//                    the team, who send the money back by hand.
// The app's confirm call and the Razorpay webhook both end in settleAddOn; whichever comes second changes nothing.
import "server-only";
import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { ADD_ON_COLLECTION, addItemsCore } from "./addItemsCore";
import { invalidateOrdersCache } from "./ordersCache";
import { createRazorpayOrder, razorpayConfigured, razorpayKeyId } from "./razorpay";
import { notifyStoreOfOrder } from "./roleNotify";
import { runAfter } from "./timing";
import { raise } from "./watch";
import type { CartLine } from "./variants";
import type { AvailabilityReader } from "@/lib/catalog/availability";

const addOns = (store: Firestore) => store.collection(ADD_ON_COLLECTION);

export type AddOnPayment = { provider: "razorpay"; keyId: string; razorpayOrderId: string; amount: number; currency: string };

/** Opens (or returns, on a retry) the payment for one add request. */
export async function startAddOnPayment(
  store: Firestore,
  input: { uid: string; orderId: string; requestId: string; lines: CartLine[]; paise: number; now?: number },
  deps: { create: typeof createRazorpayOrder; configured: () => boolean; keyId: () => string } = { create: createRazorpayOrder, configured: razorpayConfigured, keyId: razorpayKeyId },
): Promise<{ ok: true; payment: AddOnPayment } | { ok: false; status: number; error: string }> {
  if (!deps.configured()) return { ok: false, status: 503, error: "Online payment is not working right now. Try again in a while." };
  const now = input.now ?? Date.now();
  const ref = addOns(store).doc(`${input.orderId}__${input.requestId}`);
  const old = (await ref.get()).data();
  if (old && old.status !== "PENDING_PAYMENT") return { ok: false, status: 409, error: "This payment was already made. Open your order to see it." };
  if (old && old.paise === input.paise && typeof old.razorpayOrderId === "string") {
    return { ok: true, payment: { provider: "razorpay", keyId: deps.keyId(), razorpayOrderId: old.razorpayOrderId, amount: input.paise, currency: "INR" } };
  }
  // A request asked again at another price needs a new id: its first payment page may still be open.
  if (old) return { ok: false, status: 409, error: "The price changed. Check the bag and add the items again." };
  try {
    const paid = await deps.create(input.paise / 100, `add-${input.orderId}`, { orderId: input.orderId, kind: "add_items" });
    await ref.set({ uid: input.uid, orderId: input.orderId, requestId: input.requestId, lines: input.lines, paise: input.paise, razorpayOrderId: paid.id, status: "PENDING_PAYMENT", createdAt: now, updatedAt: now });
    return { ok: true, payment: { provider: "razorpay", keyId: deps.keyId(), razorpayOrderId: paid.id, amount: paid.amount, currency: paid.currency } };
  } catch {
    return { ok: false, status: 502, error: "The payment could not be started. Try again in a moment." };
  }
}

export type Settled = { state: "APPLIED"; orderId: string } | { state: "REFUND_DUE"; orderId: string; paise: number } | { state: "NOT_FOUND" };

/** A genuine payment arrived for this Razorpay order: adds the items, or leaves the refund to the team. Safe to repeat. */
export async function settleAddOn(
  store: Firestore,
  input: { razorpayOrderId: string; paymentId: string; uid?: string; now?: number; availability?: AvailabilityReader },
  tell: { raise: typeof raise; store: typeof notifyStoreOfOrder; after: typeof runAfter } = { raise, store: notifyStoreOfOrder, after: runAfter },
): Promise<Settled> {
  const now = input.now ?? Date.now();
  const doc = (await addOns(store).where("razorpayOrderId", "==", input.razorpayOrderId).limit(1).get()).docs[0];
  const a = doc?.data();
  if (!doc || !a || (input.uid !== undefined && a.uid !== input.uid)) return { state: "NOT_FOUND" };
  const orderId = String(a.orderId);
  const paise = Number(a.paise);
  if (a.status === "APPLIED") return { state: "APPLIED", orderId };
  if (a.status === "REFUND_DUE") return { state: "REFUND_DUE", orderId, paise };

  const r = await addItemsCore(store, { uid: String(a.uid), orderId, lines: a.lines as CartLine[], requestId: String(a.requestId), paid: { paymentId: input.paymentId, paise, addOnId: doc.id }, now, availability: input.availability });
  if (r.ok) {
    invalidateOrdersCache(String(a.uid));
    if (!r.replay) await tell.after("add items: tell store", () => tell.store(orderId, "items_added"));
    return { state: "APPLIED", orderId };
  }
  // Paid, but it can no longer be added. Saved with the order in one transaction, once.
  const state = await store.runTransaction(async (tx) => {
    const orderRef = store.collection("orders").doc(orderId);
    const [cur, order] = [(await tx.get(doc.ref)).data(), (await tx.get(orderRef)).data()];
    if (cur?.status !== "PENDING_PAYMENT") return String(cur?.status);
    tx.update(doc.ref, { status: "REFUND_DUE", paymentId: input.paymentId, reason: r.code, updatedAt: now });
    if (order) {
      const reason = `₹${paise / 100} paid for items that could not be added. Refund it by hand in Razorpay: ${input.paymentId}`;
      tx.update(orderRef, { needsReview: true, reviewReason: reason, updatedAt: now, events: [...(Array.isArray(order.events) ? order.events : []), { at: now, actor: "GlowVai refunds", event: reason, internal: true }] });
    }
    return "REFUND_DUE";
  });
  if (state === "APPLIED") return { state: "APPLIED", orderId };
  invalidateOrdersCache(String(a.uid));
  await tell.after("add items: tell team", () => tell.raise(store, { kind: "REFUND_BY_HAND", side: "ORDER", orderId, partyId: doc.id, partyName: orderId, detail: `Refund ₹${paise / 100} by hand (${input.paymentId})` }));
  return { state: "REFUND_DUE", orderId, paise };
}

/** The webhook's way in, for a customer who closed the app right after paying. False when the payment is not one of these. */
export async function addOnWebhook(store: Firestore, event: string, payment: { id?: string; order_id?: string }): Promise<boolean> {
  if (!payment.order_id) return false;
  if (event !== "payment.captured") return !(await addOns(store).where("razorpayOrderId", "==", payment.order_id).limit(1).get()).empty;
  if (!payment.id) return false;
  return (await settleAddOn(store, { razorpayOrderId: payment.order_id, paymentId: payment.id })).state !== "NOT_FOUND";
}

/** The order an added-items payment belongs to, so a refund made in the Razorpay dashboard shows on it. */
export async function orderOfAddOnPayment(store: Firestore, paymentId: string): Promise<DocumentReference | null> {
  const doc = (await addOns(store).where("paymentId", "==", paymentId).limit(1).get()).docs[0];
  // Only what became part of the order's total: refunding money that never joined it changes nothing on the order.
  return doc && doc.get("status") === "APPLIED" ? store.collection("orders").doc(String(doc.get("orderId"))) : null;
}

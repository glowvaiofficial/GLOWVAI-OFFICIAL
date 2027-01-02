import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { verifyWebhookSignature } from "@/lib/shop/razorpay";
import { addOnWebhook, orderOfAddOnPayment } from "@/lib/shop/addOnPayment";
import { applyRefundEvent, extraPaymentIds, refundNotes, type RazorpayRefundEntity } from "@/lib/shop/refunds";
import { paymentArrivalTx, paymentFailedTx, refundLatePaymentLive } from "@/lib/shop/pendingOrders";
import { isClosedUnpaid, lateRefundDue, latePaymentPatch } from "@/lib/shop/latePayment";
import { notifyCustomer } from "@/lib/shop/notify";
import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { notifyOrderEventById } from "@/lib/shop/orderEvents";
import { notifyOfferPool } from "@/lib/vendor/notify";
import { offerTimesFor } from "@/lib/promise/rules";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { topupWebhookLive } from "@/lib/shop/wallet/live";
import { qrEventFacts } from "@/lib/rider/codQr";
import { handleQrWebhook } from "@/lib/rider/codQrStore";

export const dynamic = "force-dynamic";
// The new-order ring repeats in the background after the answer (lib/vendor/notify.ts).
export const maxDuration = 300;

// Payment states an earlier event or verify already settled. A late or repeated payment.captured must not undo them
// (for example, flip a refunded order back to PAID).
const UNSETTLED = new Set(["PENDING", "FAILED"]);

interface RazorpayEvent {
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string; status?: string; notes?: Record<string, unknown> } };
    qr_code?: { entity?: { id?: string; notes?: Record<string, unknown> } };
    refund?: { entity?: RazorpayRefundEntity };
  };
}

// Razorpay server-to-server events. Payment is confirmed here even if the customer closes the browser before verify.
// Refund events (refund.processed, refund.failed) update the matching entry in orders/{id}.refunds.
// Signature is checked against the exact raw body with RAZORPAY_WEBHOOK_SECRET.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "razorpay-webhook-post", 120);
  if (ipLimited) return ipLimited;
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") ?? "")) return json({ ok: false }, 400);
  let event: RazorpayEvent;
  try {
    event = JSON.parse(raw) as RazorpayEvent;
  } catch {
    return json({ ok: false }, 400);
  }

  if (event.event === "refund.processed" || event.event === "refund.failed") {
    return handleRefund(event.event, event.payload?.refund?.entity);
  }

  // Cash-on-delivery door QR: qr_code.credited, or a payment.captured that has no Razorpay order (a QR payment never has one)
  // and carries the order id in its notes. The QR id and the exact amount are checked against the stored order.
  if (event.event === "qr_code.credited" || (event.event === "payment.captured" && !event.payload?.payment?.entity?.order_id)) {
    const facts = qrEventFacts(event as Parameters<typeof qrEventFacts>[0]);
    if (facts) {
      await handleQrWebhook(facts);
      return json({ ok: true });
    }
    if (event.event === "qr_code.credited") return json({ ok: true, ignored: true });
  }

  const entity = event.payload?.payment?.entity;
  if (!entity?.order_id) return json({ ok: true, ignored: true });
  const found = await db().collection("orders").where("razorpayOrderId", "==", entity.order_id).limit(1).get();
  const doc = found.docs[0];
  if (!doc) {
    // Not an order: it may be the payment for items added to one.
    if (await addOnWebhook(db(), event.event ?? "", entity)) return json({ ok: true });
    // Or a GlowVai Coins top-up. Top-ups credit through the same idempotent path as the verify call.
    if (!entity.id) return json({ ok: true, ignored: true });
    const topup = await topupWebhookLive(event.event ?? "", {
      id: entity.id,
      order_id: entity.order_id,
      amount: Number(entity.amount),
      currency: String(entity.currency ?? ""),
      status: String(entity.status ?? ""),
    });
    return json({ ok: true, ...(topup ? {} : { ignored: true }) });
  }
  const now = Date.now();
  const store = db();
  // Set inside the transaction when this event changed the order; the customer is told after it commits.
  let notice = null as { uid: string; type: "order_placed" | "payment_failed" } | null;
  let offerPool: { orderId: string; pincode: string } | null = null;
  // Set when this capture is for an order already closed as unpaid: refunded after the transaction, never placed.
  let lateRefund = false;
  // The order, its platform stock and its coins change together: a failed payment gives the stock and the coins back
  // (once each), and a payment confirmed after that takes them again. A payment for an order already closed as unpaid
  // is not placed: it is refunded (lib/shop/latePayment.ts). The order is read inside the transaction before anything
  // is written.
  await store.runTransaction(async (tx) => {
    // Firestore runs this again when verify writes the order at the same moment: start clean, so only the call that really
    // placed the order rings the stores and tells the customer.
    notice = null;
    offerPool = null;
    lateRefund = false;
    const snap = await tx.get(doc.ref);
    const o = snap.data();
    if (!snap.exists || !o) return;
    const history = Array.isArray(o.events) ? o.events : [];
    if (event.event === "payment.captured" && entity.id && isClosedUnpaid(o)) {
      // The order was closed (expired, replaced or cancelled) before the money arrived: it stays cancelled, its stock
      // and coins are not taken again, and the payment is refunded below.
      tx.update(doc.ref, latePaymentPatch(o, { paymentId: entity.id, now, via: "webhook" }));
      lateRefund = true;
    } else if (event.event === "payment.captured" && lateRefundDue(o, String(entity.id ?? ""))) {
      // A repeat of a late capture whose refund is not done yet (or verify recorded it first): try the refund again.
      lateRefund = true;
    } else if (event.event === "payment.captured" && !isClosedUnpaid(o) && UNSETTLED.has(String(o.payment?.status ?? "PENDING"))) {
      const arrival = await paymentArrivalTx(tx, store, doc.id, o, now);
      arrival.commit();
      tx.update(doc.ref, {
        status: "PLACED",
        // Stores are offered the order from now (at night: from opening time), not from when checkout began (lib/shop/slots.ts).
        ...offerTimesFor(o, now),
        "payment.status": "PAID",
        "payment.paymentId": entity.id ?? null,
        transactionId: entity.id ?? null,
        ...arrival.patch,
        updatedAt: now,
        events: [...history, { at: now, actor: "Payment provider", event: "Payment confirmed" }, ...arrival.notes],
      });
      notice = { uid: String(o.userId ?? ""), type: "order_placed" };
      offerPool = { orderId: String(o.orderId ?? ""), pincode: String((o.shippingAddress as { pincode?: unknown } | undefined)?.pincode ?? "") };
    } else if (event.event === "payment.failed" && o.payment?.status === "PENDING") {
      const release = await paymentFailedTx(tx, store, doc.id, o, now);
      release.commit();
      tx.update(doc.ref, {
        "payment.status": "FAILED",
        ...release.patch,
        updatedAt: now,
        events: [...history, { at: now, actor: "Payment provider", event: "Payment failed" }],
      });
      // An order already closed as unpaid needs no "payment failed" message on top.
      if (String(o.status ?? "") !== "CANCELLED") notice = { uid: String(o.userId ?? ""), type: "payment_failed" };
    }
  });
  // Refund of a late payment on a closed order. Never throws: a failure flags the order for the team (needsReview).
  if (lateRefund && entity.id) await refundLatePaymentLive(store, doc.id, entity.id);
  // Customer notification after the transaction. notifyCustomer never throws, so the webhook still answers Razorpay.
  if (notice?.uid) await notifyCustomer(notice.uid, { type: notice.type, relatedId: doc.id });
  if (notice) await logOrderEvent(doc.id, notice.type === "payment_failed" ? "payment_failed" : "payment_success", "Payment provider");
  const pool = offerPool as { orderId: string; pincode: string } | null;
  // After the answer, like verify: Razorpay must not wait for the store pushes.
  if (pool) deferAfterResponse(() => notifyOfferPool(store, pool.orderId, pool.pincode));
  return json({ ok: true });
}

// Finds the order by the refund's notes.orderId (set when the shop asks for the refund), or else by the payment id
// (a refund made from the Razorpay dashboard), and updates its refund entry in a transaction.
async function handleRefund(eventName: string, entity: RazorpayRefundEntity | undefined) {
  if (!entity?.id) return json({ ok: true, ignored: true });
  const store = db();
  const { orderId } = refundNotes(entity);
  let ref = /^[A-Za-z0-9_-]{1,140}$/.test(orderId) ? store.collection("orders").doc(orderId) : null;
  if (ref && !(await ref.get()).exists) ref = null;
  if (!ref && entity.payment_id) {
    const found = await store.collection("orders").where("payment.paymentId", "==", entity.payment_id).limit(1).get();
    ref = found.docs[0]?.ref ?? null;
    if (!ref) ref = await orderOfAddOnPayment(store, entity.payment_id);
  }
  if (!ref) return json({ ok: true, ignored: true });
  const target = ref;
  await store.runTransaction(async (tx) => {
    const snap = await tx.get(target);
    const order = snap.data();
    if (!snap.exists || !order) return;
    // The payment must be the one refunded, so a refund event can never touch another order.
    if (entity.payment_id && order.payment?.paymentId && order.payment.paymentId !== entity.payment_id && !extraPaymentIds(order).includes(entity.payment_id)) return;
    const patch = applyRefundEvent(order, eventName, entity, Date.now());
    if (patch) tx.update(target, patch);
  });
  if (eventName === "refund.processed") await notifyOrderEventById(target.id, "refund_completed");
  else if (eventName === "refund.created") await notifyOrderEventById(target.id, "refund_initiated");
  return json({ ok: true });
}

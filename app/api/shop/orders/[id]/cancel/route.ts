import { runAfter } from "@/lib/shop/timing";
import { notifyRiderOfOrder, notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { NextRequest } from "next/server";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { customerFrom, db, json, limitByIp, limitByUser, text } from "@/lib/shop/server";
import { planRelease } from "@/lib/shop/platformStock";
import { readProductStock, writeStockChanges } from "@/lib/shop/platformStockTx";
import { firestoreRepo, wrapTx } from "@/lib/shop/growth/firestoreRepo";
import { releaseCoinsTx } from "@/lib/shop/pendingPayment";
import { VARIANT_ID_PATTERN, planVariantRelease, reservedProductIds } from "@/lib/shop/variants";
import { writeVariantStockChanges } from "@/lib/shop/variantStockTx";
import { notifyOrderEvent } from "@/lib/shop/orderEvents";
import { closeUnpaidOrder, refundLatePaymentLive } from "@/lib/shop/pendingOrders";
import { autoRefundPatch, refundablePaymentId } from "@/lib/shop/latePayment";
import { capturedPaise } from "@/lib/shop/refunds";
import { moneyEnabled, refundToMoneyTx } from "@/lib/shop/money";
import { closeIncidents } from "@/lib/shop/watch";
import { isUnpaidPending } from "@/lib/shop/pendingPayment";
import { invalidateOrdersCache } from "@/lib/shop/ordersCache";

export const dynamic = "force-dynamic";

// A customer can cancel their own order until it is packed: while it waits for a store (PLACED) or after a store
// accepted it (VENDOR_ACCEPTED), and only when the admin has not started on it. Stock a store reserved on accept is
// given back to that store in the same transaction. An online order that is still waiting for its payment
// (PAYMENT_PENDING) can be cancelled too: its stock and coins come back at once instead of when it expires.
const CANCELLABLE = new Set(["PLACED", "VENDOR_ACCEPTED", "PAYMENT_PENDING"]);
const SETTLED_PAYMENT = new Set(["PAID", "PARTIALLY_REFUNDED", "REFUNDED"]);
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "cancel-post", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "cancel", 60);
  if (userLimited) return userLimited;
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // Where the money of a paid order goes: "money" keeps it as GlowVai Money at once (only for a signed-in phone account, whose
  // wallet cannot be lost with the phone). Anything else, older apps included: back to the original payment method.
  const keepAsMoney = body.refundTo === "money" && customer.phoneAccount && moneyEnabled();
  const reason = text(body.reason, 200) || "Cancelled by the customer";

  const store = db();
  const repo = firestoreRepo(store);
  const ref = store.collection("orders").doc(id);
  // An online order still waiting for payment is closed by the same code as the 30 minute expiry (stock and coins back,
  // once each, in one transaction), so a cancel and an expiry can never differ. It is only closed for its owner; anything
  // else (not found, someone else's, already paid or closed meanwhile) falls through to the checks below, which answer
  // 404 or 409 without saying more.
  const first = await ref.get();
  if (first.exists && first.data()?.userId === customer.uid && isUnpaidPending(first.data() ?? {})) {
    if (await closeUnpaidOrder(store, id, "CUSTOMER", Date.now(), customer.uid)) {
      invalidateOrdersCache(customer.uid);
      await notifyOrderEvent(customer.uid, "cancelled", id);
      return json({ ok: true });
    }
  }
  const overlayRef = store.collection("admin_orders").doc(id);
  let refundPaymentId = "";
  let refundedTo: "money" | "source" | null = null;
  try {
    await store.runTransaction(async (tx) => {
      const [snap, overlay] = await Promise.all([tx.get(ref), tx.get(overlayRef)]);
      const o = snap.data();
      if (!snap.exists || !o || o.userId !== customer.uid) throw new Error("NOT_FOUND");
      const adminFulfilment = String(overlay.data()?.fulfilment ?? "");
      if (!CANCELLABLE.has(String(o.status)) || (adminFulfilment && adminFulfilment !== "CREATED")) throw new Error("TOO_LATE");
      // A payment that went through while the order still showed as pending is confirmed, not cancelled here.
      if (String(o.status) === "PAYMENT_PENDING" && SETTLED_PAYMENT.has(String(o.payment?.status ?? ""))) throw new Error("TOO_LATE");

      // Reserved stock goes back to the store. All reads happen before any write (Firestore transaction rule).
      const reservation = (o.stockReservation ?? null) as { vendorUid?: unknown; items?: unknown; releasedAt?: unknown } | null;
      const releases: { ref: DocumentReference; quantity: number }[] = [];
      if (reservation && typeof reservation.vendorUid === "string" && reservation.vendorUid && !reservation.releasedAt && Array.isArray(reservation.items)) {
        const inventory = store.collection("vendors").doc(reservation.vendorUid).collection("vendorInventory");
        // A line is the product id, or "productId::variantId" for one option of a product (vendor per-option stock).
        const lines = (reservation.items as { productId?: unknown; variantId?: unknown; quantity?: unknown }[])
          .map((it) => {
            const productId = String(it?.productId ?? "");
            const variantId = typeof it?.variantId === "string" && it.variantId ? it.variantId : null;
            return { key: variantId ? `${productId}::${variantId}` : productId, productId, variantId, quantity: Math.floor(Number(it?.quantity) || 0) };
          })
          .filter((it) => /^[A-Za-z0-9_-]{1,140}$/.test(it.productId) && (!it.variantId || VARIANT_ID_PATTERN.test(it.variantId)) && it.quantity > 0);
        if (lines.length) {
          const snaps = await tx.getAll(...lines.map((it) => inventory.doc(it.key)));
          // A line the store has since deleted is not re-created.
          snaps.forEach((s, i) => s.exists && releases.push({ ref: s.ref, quantity: lines[i].quantity }));
        }
      }

      // Platform stock reserved at checkout goes back once (planRelease is empty after the first release).
      const platformStock = await readProductStock(tx, store, reservedProductIds(reservation));
      const platformChanges = planRelease(reservation, platformStock);
      const variantChanges = planVariantRelease(reservation, platformStock);

      const now = Date.now();
      refundPaymentId = refundablePaymentId(o, overlay.data());
      // Coins redeemed on this order go back to the wallet, once: nothing is credited when they are already back (for
      // example after a failed payment), and the entry key is per order and cycle, so a second cancel (or a retry)
      // credits nothing more. Read here, written below with the other writes.
      const coins = await releaseCoinsTx(wrapTx(tx, store), (path) => repo.ref(path), o, {
        uid: customer.uid,
        orderId: id,
        reason: `Coins returned for cancelled order ${id}`,
        actor: "customer",
        now,
      });
      const paidPaise = capturedPaise(o);
      const kept = keepAsMoney && refundPaymentId && paidPaise > 0 ? await refundToMoneyTx(wrapTx(tx, store), (path) => repo.ref(path), { uid: customer.uid, orderId: id, paymentId: refundPaymentId, paise: paidPaise, now }) : null;
      if (kept) refundPaymentId = ""; // nothing goes back through Razorpay
      refundedTo = kept ? "money" : refundPaymentId ? "source" : null;

      for (const r of releases) tx.update(r.ref, { stock: FieldValue.increment(r.quantity), updatedAt: now });
      writeStockChanges(tx, store, platformChanges, now);
      writeVariantStockChanges(tx, store, variantChanges, now);
      coins.commit();
      kept?.commit();
      tx.update(ref, {
        status: "CANCELLED",
        cancellationReason: reason,
        cancelledBy: "customer",
        ...(String(o.status) === "PAYMENT_PENDING" ? { closedUnpaid: "CUSTOMER" } : {}),
        // Paid online: refunded in full below, without waiting for staff. Any other paid order is a refund for staff to approve
        // (same marker as a failed delivery).
        ...(kept
          ? kept.patch
          : refundPaymentId
          ? autoRefundPatch(refundPaymentId, "customer_cancel", now)
          : String(o.payment?.status ?? "") === "PAID" && paidPaise > 0
            ? { refundRequested: { at: now, reason, source: "customer_cancel" } }
            : {}),
        updatedAt: now,
        ...(reservation ? { "stockReservation.releasedAt": now } : {}),
        ...coins.patch,
        events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: "Customer", event: `Order cancelled: ${reason}` }, ...(kept ? [kept.event] : [])],
      });
    });
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code === "NOT_FOUND") return json({ ok: false, error: "Order not found." }, 404);
    if (code === "TOO_LATE") return json({ ok: false, error: "This order is already packed or on its way. Contact support to cancel it." }, 409);
    throw err;
  }
  invalidateOrdersCache(customer.uid);
  // Customer notification. notifyCustomer never throws, so the cancellation stands even if it fails.
  await notifyOrderEvent(customer.uid, "cancelled", id);
  // Never sent twice, retried by the daily cron, and flagged for staff when Razorpay refuses (lib/shop/latePayment.ts).
  if (refundPaymentId) await runAfter("cancel: refund", () => refundLatePaymentLive(store, id, refundPaymentId));
  await runAfter("cancel: close alerts", () => closeIncidents(store, id));
  // The store that accepted it and the rider who holds it are told, after the answer.
  await runAfter("cancel: tell store and rider", async () => {
    await Promise.all([notifyStoreOfOrder(id, "cancelled"), notifyRiderOfOrder(id, "cancelled")]);
  });
  return json({ ok: true, refundedTo });
}

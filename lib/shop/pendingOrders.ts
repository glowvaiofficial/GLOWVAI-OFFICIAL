// Firestore side of the unpaid-online-order rules (lib/shop/pendingPayment.ts): closing an unpaid order (expired or
// replaced by a newer one), reusing it for a retry of the same bag, the lazy and the daily expiry, and the reply sent
// for an Idempotency-Key replay. Every stock and coin change happens in one transaction with the order read first, so
// running any of these twice changes nothing the second time.
import "server-only";
import type { DocumentData, Firestore, Transaction } from "firebase-admin/firestore";
import { firestoreRepo, wrapTx } from "./growth/firestoreRepo";
import { planRelease, type ProductStock } from "./platformStock";
import { releaseStockTx, retakeStockTx } from "./platformStockTx";
import { planVariantRelease } from "./variants";
import { razorpayKeyId } from "./razorpay";
import { createRazorpayRefund, findRazorpayRefund } from "./refunds";
import type { RefundProvider, RefundStore } from "./refundFlow";
import { refundLatePayment, type LateRefundResult } from "./latePayment";
import {
  IDEMPOTENCY_COLLECTION,
  IDEMPOTENCY_WINDOW_MS,
  decidePendingOrder,
  idempotentOrderId,
  isPendingExpired,
  isUnpaidPending,
  paymentWindowStart,
  coinsShortNote,
  releaseCoinsTx,
  retakeCoinsTx,
} from "./pendingPayment";

export type CloseMode = "EXPIRED" | "SUPERSEDED" | "CUSTOMER";

const CLOSE_TEXT: Record<CloseMode, { reason: string; event: string; coins: string }> = {
  EXPIRED: {
    reason: "Payment was not completed in time",
    event: "Order closed: the payment was not completed in time. Stock and coins were released.",
    coins: "Coins returned: the payment for order {id} was not completed",
  },
  SUPERSEDED: {
    reason: "Replaced by a newer order",
    event: "Order closed: the customer placed a newer order before paying. Stock and coins were released.",
    coins: "Coins returned: order {id} was replaced before it was paid",
  },
  CUSTOMER: {
    reason: "Cancelled by the customer before paying",
    event: "Order cancelled by the customer before paying. Stock and coins were released.",
    coins: "Coins returned for cancelled order {id}",
  },
};

// Who is recorded as ending the order, for each way of closing it.
export const CLOSED_BY: Record<CloseMode, { by: string; actor: string }> = {
  EXPIRED: { by: "system", actor: "System" },
  SUPERSEDED: { by: "system", actor: "System" },
  CUSTOMER: { by: "customer", actor: "Customer" },
};

// Closes one unpaid online order: platform stock and coins go back (each once) and the order is CANCELLED. EXPIRED
// only closes an order whose payment window has passed. A paid, cancelled or COD order is never touched. A payment that
// Razorpay captures later does not place it again: it is refunded automatically (lib/shop/latePayment.ts).
// CUSTOMER is the customer's own cancel: it closes the order exactly like the expiry does (same stock and coin release,
// same ledger keys), at any time inside the window, and only when `ownerUid` owns the order (otherwise nothing changes).
export async function closeUnpaidOrder(store: Firestore, orderId: string, mode: CloseMode, now = Date.now(), ownerUid?: string): Promise<boolean> {
  const repo = firestoreRepo(store);
  const ref = store.collection("orders").doc(orderId);
  return store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const o = snap.data();
    if (!snap.exists || !o || !isUnpaidPending(o)) return false;
    if (ownerUid !== undefined && String(o.userId ?? "") !== ownerUid) return false;
    if (mode === "EXPIRED" && !isPendingExpired(o, now)) return false;
    const text = CLOSE_TEXT[mode];
    // Reads first (coins, then stock), then the writes.
    const coins = await releaseCoinsTx(wrapTx(tx, store), (p) => repo.ref(p), o, {
      uid: String(o.userId ?? ""),
      orderId,
      reason: text.coins.replace("{id}", orderId),
      actor: CLOSED_BY[mode].by,
      now,
    });
    const stock = await releaseStockTx(tx, store, o.stockReservation, now);
    coins.commit();
    tx.update(ref, {
      status: "CANCELLED",
      cancellationReason: text.reason,
      cancelledBy: CLOSED_BY[mode].by,
      closedUnpaid: mode,
      ...stock.patch,
      ...coins.patch,
      updatedAt: now,
      events: [...(Array.isArray(o.events) ? o.events : []), { at: now, actor: CLOSED_BY[mode].actor, event: text.event }],
    });
    return true;
  });
}

// The customer's unpaid online orders (at most `max`). Two equality filters: served by the single-field indexes.
async function pendingOrdersOf(store: Firestore, uid: string, max = 20) {
  const snap = await store.collection("orders").where("userId", "==", uid).where("status", "==", "PAYMENT_PENDING").limit(max).get();
  return snap.docs;
}

// The stock as it would be without the units this customer's own unpaid orders hold. For a first check only: the order
// transaction reads the real stock after those orders are closed. A failed read changes nothing.
export async function withOwnHolds(store: Firestore, uid: string, stock: Map<string, ProductStock | undefined>): Promise<Map<string, ProductStock | undefined>> {
  const out = new Map(stock);
  const docs = await pendingOrdersOf(store, uid).catch(() => []);
  for (const d of docs) {
    const o = d.data();
    if (!isUnpaidPending(o)) continue;
    for (const c of planRelease(o.stockReservation, out)) out.set(c.productId, { ...out.get(c.productId), stock: c.after });
    for (const v of planVariantRelease(o.stockReservation, out)) out.set(v.productId, { ...out.get(v.productId), variants: v.variants } as ProductStock);
  }
  return out;
}

// Lazy expiry: closes this customer's unpaid orders whose window has passed. Called when their orders are read. Never
// throws: a failure leaves the orders for the next read or the daily sweep.
export async function expirePendingForCustomer(store: Firestore, uid: string, now = Date.now()): Promise<number> {
  let closed = 0;
  try {
    for (const d of await pendingOrdersOf(store, uid)) {
      if (!isPendingExpired(d.data(), now)) continue;
      if (await closeUnpaidOrder(store, d.id, "EXPIRED", now).catch(() => false)) closed++;
    }
  } catch (err) {
    console.error("[orders] lazy expiry failed", err instanceof Error ? err.message : err);
  }
  return closed;
}

// Lazy expiry of one order the customer opened. Returns true when it was closed (read it again for the new state).
export async function expireIfStale(store: Firestore, orderId: string, order: DocumentData, now = Date.now()): Promise<boolean> {
  if (!isPendingExpired(order, now)) return false;
  return closeUnpaidOrder(store, orderId, "EXPIRED", now).catch((err) => {
    console.error("[orders] expiry failed", err instanceof Error ? err.message : err);
    return false;
  });
}

// Closes the unpaid orders whose payment window has passed, so the units they hold can be bought. Returns how many.
export async function closeExpiredUnpaid(store: Firestore, now = Date.now(), max = 50): Promise<number> {
  let expired = 0;
  const pending = await store.collection("orders").where("status", "==", "PAYMENT_PENDING").limit(max).get();
  for (const d of pending.docs) {
    if (!isPendingExpired(d.data(), now)) continue;
    if (await closeUnpaidOrder(store, d.id, "EXPIRED", now).catch(() => false)) expired++;
  }
  return expired;
}

// Daily backstop (run by the existing cleanup cron): closes expired unpaid orders and deletes Idempotency-Key records
// older than their window. Bounded per run; the next run continues. Returns counts only.
export async function sweepUnpaidOrders(store: Firestore, now = Date.now(), max = 300): Promise<{ expired: number; keysDeleted: number; lateRefundsRetried: number }> {
  const expired = await closeExpiredUnpaid(store, now, max);
  const keys = await store.collection(IDEMPOTENCY_COLLECTION).where("expiresAt", "<", now).limit(max).get();
  if (!keys.empty) {
    const batch = store.batch();
    keys.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  // Late payments on closed orders whose refund was started but never recorded (for example the function stopped
  // mid-way): the refund is tried again (idempotent; it looks up an earlier attempt before sending).
  let lateRefundsRetried = 0;
  const stuck = await store.collection("orders").where("latePayment.status", "==", "REFUNDING").limit(50).get();
  for (const d of stuck.docs) {
    const late = d.data().latePayment as { paymentId?: unknown; at?: unknown } | undefined;
    if (typeof late?.paymentId !== "string" || now - Number(late.at ?? 0) < 10 * 60_000) continue;
    await refundLatePaymentLive(store, d.id, late.paymentId);
    lateRefundsRetried++;
  }
  return { expired, keysDeleted: keys.size, lateRefundsRetried };
}

// The reply for an order that already exists (an Idempotency-Key replay or a reused unpaid order). An unpaid online
// order still inside its window carries the Razorpay details, so the app can open the payment again.
export function existingOrderReply(orderId: string, o: DocumentData, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const online = String(o.payment?.method ?? "") === "ONLINE";
  const body: Record<string, unknown> = {
    ok: true,
    orderId: o.orderId ?? orderId,
    trackingId: o.trackingId ?? null,
    pricing: o.pricing ?? null,
    status: String(o.status ?? ""),
    ...extra,
  };
  if (!online) body.transactionId = o.transactionId ?? null;
  if (online && isUnpaidPending(o) && typeof o.razorpayOrderId === "string" && o.razorpayOrderId) {
    body.payment = {
      provider: "razorpay",
      keyId: razorpayKeyId(),
      razorpayOrderId: o.razorpayOrderId,
      amount: Math.round(Number(o.pricing?.grandTotal ?? 0) * 100),
      currency: "INR",
    };
  }
  return body;
}

const RETRY_AFTER_MS = 60_000;

// The order an Idempotency-Key already created for this customer, when it is still inside the 24 hour window. An
// unpaid order past its payment window is closed first, so the reply shows its real state.
export async function idempotentReplay(store: Firestore, uid: string, docId: string, now = Date.now()): Promise<Record<string, unknown> | null> {
  const rec = await store.collection(IDEMPOTENCY_COLLECTION).doc(docId).get();
  const orderId = idempotentOrderId(rec.data(), uid, now);
  if (!orderId) return null;
  const ref = store.collection("orders").doc(orderId);
  let snap = await ref.get();
  if (!snap.exists || snap.data()?.userId !== uid) return null;
  if (await expireIfStale(store, orderId, snap.data() as DocumentData, now)) snap = await ref.get();
  const o = snap.data() as DocumentData;
  // "Try again" on an order still waiting for its payment: its time starts again, and stock or coins given back by a failed
  // attempt are taken again. An automatic re-send moments after the first one changes nothing.
  const givenBack = Boolean(o.stockReservation?.releasedAt) || Boolean(o.coinsReleasedAt);
  if (isUnpaidPending(o) && (givenBack || now - (paymentWindowStart(o) ?? now) > RETRY_AFTER_MS)) {
    const again = await reusePendingOrder(store, orderId, { uid, bagKey: String(o.bagKey ?? ""), grandTotal: Number(o.pricing?.grandTotal), now, idempotencyDocId: null });
    if (again.kind === "reused") return { ...again.body, replayed: true };
  }
  return existingOrderReply(orderId, o, { replayed: true });
}

// The Idempotency-Key record written with the order (same transaction).
export function idempotencyRecord(uid: string, orderId: string, now: number) {
  return { uid, orderId, createdAt: now, expiresAt: now + IDEMPOTENCY_WINDOW_MS };
}

export type ReuseResult =
  | { kind: "reused"; body: Record<string, unknown> }
  | { kind: "replay"; orderId: string }
  | { kind: "not-reusable" };

// A retry of the same bag inside the window: the existing unpaid order is paid instead of creating a new one. Its
// Razorpay order is reused (Razorpay refuses a second payment on an order already paid, so the customer cannot pay
// twice). If a failed payment had given its stock or coins back, they are taken again here, strictly: when they are no
// longer there the order is not reusable and the caller closes it and places a fresh order (which reports the problem).
export async function reusePendingOrder(
  store: Firestore,
  orderId: string,
  input: { uid: string; bagKey: string; grandTotal: number; now: number; idempotencyDocId: string | null },
): Promise<ReuseResult> {
  const repo = firestoreRepo(store);
  const ref = store.collection("orders").doc(orderId);
  const idemRef = input.idempotencyDocId ? store.collection(IDEMPOTENCY_COLLECTION).doc(input.idempotencyDocId) : null;
  class NotReusable extends Error {}
  try {
    return await store.runTransaction(async (tx): Promise<ReuseResult> => {
      const snap = await tx.get(ref);
      const o = snap.data();
      if (!snap.exists || !o) return { kind: "not-reusable" };
      if (decidePendingOrder(o, { uid: input.uid, bagKey: input.bagKey, grandTotal: input.grandTotal, online: true, now: input.now }) !== "REUSE") return { kind: "not-reusable" };
      if (idemRef) {
        const earlier = idempotentOrderId((await tx.get(idemRef)).data(), input.uid, input.now);
        if (earlier) return { kind: "replay", orderId: earlier };
      }
      const coins = await retakeCoinsTx(wrapTx(tx, store), (p) => repo.ref(p), o, { uid: input.uid, orderId, now: input.now, strict: true });
      if (!coins.ok) return { kind: "not-reusable" };
      const stock = await retakeStockTx(tx, store, o.stockReservation, input.now);
      // Writes already queued are dropped by throwing: the transaction does not commit.
      if (stock.shortNote) throw new NotReusable();
      coins.commit();
      const updated = { ...o, ...coins.patch, paymentAttemptAt: input.now, payment: { ...(o.payment ?? {}), status: "PENDING" } };
      tx.update(ref, {
        "payment.status": "PENDING",
        paymentAttemptAt: input.now,
        ...stock.patch,
        ...coins.patch,
        updatedAt: input.now,
        events: [...(Array.isArray(o.events) ? o.events : []), { at: input.now, actor: "Customer", event: "Payment retried (same order)" }],
      });
      if (idemRef) tx.set(idemRef, idempotencyRecord(input.uid, orderId, input.now));
      return { kind: "reused", body: existingOrderReply(orderId, updated, { reused: true }) };
    });
  } catch (err) {
    if (err instanceof NotReusable) return { kind: "not-reusable" };
    throw err;
  }
}

// Before a new order: the customer's other unpaid orders are expired, replaced, or (same bag) reused. Returns the reused
// order's reply when one was reused. Never throws for the cleanup part: a failure there only means a hold lasts until
// it expires.
export async function settlePendingBeforeOrder(
  store: Firestore,
  input: { uid: string; bagKey: string; grandTotal: number; online: boolean; now: number; idempotencyDocId: string | null },
): Promise<ReuseResult> {
  let docs: Awaited<ReturnType<typeof pendingOrdersOf>> = [];
  try {
    docs = await pendingOrdersOf(store, input.uid);
  } catch (err) {
    console.error("[orders] pending lookup failed", err instanceof Error ? err.message : err);
    return { kind: "not-reusable" };
  }
  // Newest first, so the most recent matching order is the one reused.
  const rows = docs.map((d) => ({ id: d.id, data: d.data() })).sort((a, b) => Number(b.data.createdAt ?? 0) - Number(a.data.createdAt ?? 0));
  let result: ReuseResult = { kind: "not-reusable" };
  for (const row of rows) {
    const decision = decidePendingOrder(row.data, input);
    if (decision === "SKIP") continue;
    if (decision === "REUSE" && result.kind === "not-reusable") {
      const reused = await reusePendingOrder(store, row.id, input);
      // The key already belongs to an order: nothing else is touched, that order is the answer.
      if (reused.kind === "replay") return reused;
      if (reused.kind === "reused") {
        result = reused;
        continue;
      }
    }
    await closeUnpaidOrder(store, row.id, decision === "EXPIRE" ? "EXPIRED" : "SUPERSEDED", input.now).catch((err) => {
      console.error("[orders] could not close an unpaid order", err instanceof Error ? err.message : err);
    });
  }
  return result;
}

// A payment confirmed by Razorpay (verify or the webhook) for a PAYMENT_PENDING order whose stock or coins were given
// back by a failed attempt: the stock and coins are taken again, never below zero. Not for an order already closed as
// unpaid (see latePayment.ts: that payment is refunded instead). Call right after the transaction reads the order and
// before any write; then call commit() and add `patch` and `notes` to the order update.
export async function paymentArrivalTx(
  tx: Transaction,
  store: Firestore,
  orderId: string,
  o: DocumentData,
  now: number,
): Promise<{ commit: () => void; patch: Record<string, unknown>; notes: { at: number; actor: string; event: string }[] }> {
  const repo = firestoreRepo(store);
  const coins = await retakeCoinsTx(wrapTx(tx, store), (p) => repo.ref(p), o, { uid: String(o.userId ?? ""), orderId, now, strict: false });
  const stock = await retakeStockTx(tx, store, o.stockReservation, now);
  const coinsDone = coins.ok ? coins : { commit: () => undefined, patch: {}, short: 0, moneyShortPaise: 0 };
  const notes: { at: number; actor: string; event: string }[] = [];
  if (stock.shortNote) notes.push({ at: now, actor: "Stock", event: stock.shortNote });
  const coinsNote = coinsShortNote(coinsDone.short);
  if (coinsNote) notes.push({ at: now, actor: "Coins", event: coinsNote });
  if (coinsDone.moneyShortPaise > 0) notes.push({ at: now, actor: "GlowVai Money", event: `₹${coinsDone.moneyShortPaise / 100} of GlowVai Money could not be taken again when the payment arrived (it was spent meanwhile). Review before dispatch.` });
  return {
    commit: coinsDone.commit,
    patch: {
      ...stock.patch,
      ...coinsDone.patch,
    },
    notes,
  };
}

// A failed payment attempt: the order's stock and coins go back (each once). Call right after the transaction reads
// the order and before any write; then call commit() and add `patch` to the order update.
export async function paymentFailedTx(
  tx: Transaction,
  store: Firestore,
  orderId: string,
  o: DocumentData,
  now: number,
): Promise<{ commit: () => void; patch: Record<string, unknown> }> {
  const repo = firestoreRepo(store);
  const coins = await releaseCoinsTx(wrapTx(tx, store), (p) => repo.ref(p), o, {
    uid: String(o.userId ?? ""),
    orderId,
    reason: `Coins returned: the payment for order ${orderId} did not go through`,
    actor: "system",
    now,
  });
  const stock = await releaseStockTx(tx, store, o.stockReservation, now);
  return { commit: coins.commit, patch: { ...stock.patch, ...coins.patch } };
}

// Refunds a payment that arrived for an order already closed as unpaid (steps 2 and 3 in latePayment.ts), through the
// shared refund flow. Safe to call from both the webhook and verify; never throws. Without Razorpay keys the order is
// flagged for the team (needsReview) instead.
export async function refundLatePaymentLive(store: Firestore, orderId: string, paymentId: string): Promise<LateRefundResult> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  const orders: RefundStore = {
    update: (id, fn) =>
      store.runTransaction(async (tx) => {
        const ref = store.collection("orders").doc(id);
        const snap = await tx.get(ref);
        const { result, patch } = fn(snap.exists ? (snap.data() as Record<string, unknown>) : null);
        if (patch && snap.exists) tx.update(ref, patch);
        return result;
      }),
  };
  const creds = keyId && secret ? { keyId, secret } : null;
  const provider: RefundProvider | null = creds
    ? {
        create: (pid, input) => createRazorpayRefund(creds, pid, input),
        find: (pid, requestId) => findRazorpayRefund(creds, pid, requestId),
      }
    : null;
  return refundLatePayment(orderId, paymentId, { store: orders, provider });
}

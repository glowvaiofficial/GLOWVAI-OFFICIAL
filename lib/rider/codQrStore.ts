// Door QR for cash-on-delivery orders: Firestore and Razorpay side. The decisions are in codQr.ts (pure). The amount is
// always read from the stored order, never from a request. Razorpay keys and responses are never logged.
import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { closeUpiQr, createUpiQr, getUpiQr, listUpiQrPayments, razorpayConfigured, RazorpayQrError } from "@/lib/shop/razorpay";
import { RiderError, NOT_FOUND_MESSAGE } from "./errors";
import type { RiderPartner } from "./auth";
import { ORDER_ID_RE } from "./assignments";
import { planQrAccess, planQrCreate, planQrPayment, qrNeedsExpiry, qrOf, qrPaid, qrView, QR_TTL_MS, type QrState } from "./codQr";
import type { Doc } from "./rules";

const orders = () => db().collection("orders");
const overlays = () => db().collection("admin_orders");
const audit = () => db().collection("riderAudit");
const str = (v: unknown) => (typeof v === "string" ? v : "");
const eventsOf = (o: Doc) => (Array.isArray(o.events) ? o.events : []);

function checkOrderId(orderId: unknown): string {
  if (typeof orderId !== "string" || !ORDER_ID_RE.test(orderId)) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  return orderId;
}

const UNAVAILABLE = () => new RiderError("QR_UNAVAILABLE", 503, "The UPI QR is not available right now. Collect cash, or press the problem button.");
const UNSURE = () => new RiderError("QR_UNAVAILABLE", 503, "Could not reach the payment service to check the QR. Try again in a moment. Do not take cash until this clears.");

const PAID_BY_QR = () => new RiderError("ALREADY_PAID_BY_QR", 409, "This order is already paid.");
const REVIEW = () => new RiderError("QR_PAYMENT_REVIEW", 409, "A payment arrived on this QR that does not match the order. Do not take cash. Press the problem button.");

async function readOrder(tx: Transaction, orderId: string) {
  const ref = orders().doc(orderId);
  const [snap, overlay] = await tx.getAll(ref, overlays().doc(orderId));
  return { ref, order: snap.exists ? (snap.data() as Doc) : null, overlay: overlay.exists ? (overlay.data() as Doc) : null };
}

async function peek(orderId: string) {
  const [snap, overlay] = await Promise.all([orders().doc(orderId).get(), overlays().doc(orderId).get()]);
  return { ref: snap.ref, order: snap.exists ? (snap.data() as Doc) : null, overlay: overlay.exists ? (overlay.data() as Doc) : null };
}

function reject(v: { code: string; status: number; message: string }): never {
  throw new RiderError(v.code, v.status, v.message);
}

const qrJson = (order: Doc) => {
  const q = qrOf(order) as Doc;
  return { id: str(q.id), imageUrl: str(q.imageUrl), amountRupees: Number(q.amountPaise) / 100, expiresAt: Number(q.expiresAt) };
};

/** POST qr: makes the QR, or returns the live one again. At most 5 QR codes per order. */
export async function createQr(partner: RiderPartner, orderIdRaw: string, now = Date.now()) {
  const orderId = checkOrderId(orderIdRaw);
  if (!razorpayConfigured()) throw UNAVAILABLE();
  // Step 1: check, count this creation and take a short lock, all in one transaction.
  const step1 = await db().runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
    const plan = planQrCreate(order, overlay, partner.id, now);
    if (!plan.ok) reject(plan);
    if (plan.reuse) return { reuse: order, amountPaise: plan.amountPaise, prevQrId: "" };
    tx.update(ref, { codQrCreations: (Number(order.codQrCreations) || 0) + 1, codQrCreating: now });
    return { reuse: null, amountPaise: plan.amountPaise, prevQrId: str((qrOf(order) as Doc | null)?.id) };
  });
  if (step1.reuse) return { qr: qrJson(step1.reuse) };

  // Step 2: Razorpay. The amount is the stored total in paise.
  const expiresAt = now + QR_TTL_MS;
  let made;
  // The older QR stays payable at Razorpay for a while after ours expires: close it first, so a payment can only land
  // on the QR the rider is showing. A payment that did land on it settles the order instead of a second QR being shown.
  if (step1.prevQrId) {
    try {
      const prev = await closeAndSettle(orderId, now);
      if (prev.review) throw REVIEW();
      if (prev.state === "PAID") throw PAID_BY_QR();
    } catch (e) {
      await orders().doc(orderId).update({ codQrCreating: 0 }).catch(() => undefined);
      throw e;
    }
  }
  try {
    made = await createUpiQr({
      amountPaise: step1.amountPaise,
      name: `GlowVai order ${orderId}`,
      description: `GlowVai order ${orderId}`,
      // Razorpay wants close_by at least 15 minutes ahead. Our own 10 minute expiry (expiresAt) still closes the QR first.
      closeBySec: Math.floor((now + 20 * 60_000) / 1000),
      notes: { orderId },
    });
  } catch (e) {
    await orders().doc(orderId).update({ codQrCreating: 0 }).catch(() => undefined);
    // Status and Razorpay's reason text. A 400/404 here usually means QR Codes are not enabled on the Razorpay account.
    console.error("[rider] qr create failed", e instanceof RazorpayQrError ? `${e.message} ${e.httpStatus} ${e.reason}` : "error");
    throw UNAVAILABLE();
  }
  const codQr = { id: made.id, amountPaise: step1.amountPaise, state: "WAITING", createdAt: now, expiresAt, imageUrl: made.imageUrl };
  const paidMeanwhile = await db().runTransaction(async (tx) => {
    const { ref, order } = await readOrder(tx, orderId);
    if (!order) return false;
    // The webhook of the older QR may arrive while the new one is being made: a paid QR is never replaced.
    if (qrPaid(order)) {
      tx.update(ref, { codQrCreating: 0 });
      return true;
    }
    tx.update(ref, { codQr, codQrCreating: 0, updatedAt: now, events: [...eventsOf(order), { at: now, actor: "Delivery partner", event: "UPI QR shown at the door" }] });
    tx.set(audit().doc(), { at: now, actor: "rider", orderId, partnerId: partner.id, action: "QR_CREATED", from: "OUT_FOR_DELIVERY", to: "OUT_FOR_DELIVERY", qrId: made.id, amountPaise: step1.amountPaise });
    return false;
  });
  if (paidMeanwhile) {
    await closeUpiQr(made.id).catch(() => undefined);
    throw PAID_BY_QR();
  }
  return { qr: { id: made.id, imageUrl: made.imageUrl, amountRupees: step1.amountPaise / 100, expiresAt } };
}

/** GET qr: cheap read of the order. A WAITING QR past its expiry is marked EXPIRED. */
export async function readQrState(partner: RiderPartner, orderIdRaw: string, now = Date.now()) {
  const orderId = checkOrderId(orderIdRaw);
  const { ref, order, overlay } = await peek(orderId);
  if (!order) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  const access = planQrAccess(order, overlay, partner.id);
  if (!access.ok) reject(access);
  if (qrNeedsExpiry(order, now)) {
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const o = snap.data() as Doc | undefined;
      if (o && qrNeedsExpiry(o, now)) tx.update(ref, { "codQr.state": "EXPIRED" });
    }).catch(() => undefined);
  }
  return qrView(order, now);
}

/** Sets the state of the QR only while it is still unsettled (never over PAID). */
async function setUnsettled(orderId: string, qrId: string, state: QrState, now: number) {
  await db().runTransaction(async (tx) => {
    const { ref, order } = await readOrder(tx, orderId);
    const q = order ? qrOf(order) : null;
    if (!order || !q || str(q.id) !== qrId || str(q.state) === "PAID") return;
    if (str(q.state) === state) return;
    tx.update(ref, { "codQr.state": state, "codQr.closedAt": now, updatedAt: now });
  });
}

/**
 * Closes the QR at Razorpay and settles what happened. Returns "PAID" when money arrived (the order is marked paid), or
 * the final unpaid state. Throws QR_UNAVAILABLE when Razorpay cannot be asked (cash stays blocked then: a QR that may be
 * paid must never be followed by cash). Used by the cancel route and by the cash route.
 */
export async function closeAndSettle(orderId: string, now = Date.now()): Promise<{ state: QrState; review?: boolean }> {
  const { order } = await peek(orderId);
  const q = order ? qrOf(order) : null;
  if (!order || !q) return { state: "CLOSED" };
  const cur = str(q.state) as QrState;
  if (cur === "PAID") return { state: "PAID" };
  const qrId = str(q.id);
  let remote;
  try {
    remote = await getUpiQr(qrId);
    if (remote.status === "active") remote = (await closeUpiQr(qrId)) ?? (await getUpiQr(qrId));
  } catch (e) {
    console.error("[rider] qr close failed", e instanceof RazorpayQrError ? `${e.message} ${e.httpStatus} ${e.reason}` : "error");
    throw UNSURE();
  }
  if (remote.paymentsReceived > 0 || remote.closeReason === "paid") {
    let payments;
    try {
      payments = await listUpiQrPayments(qrId);
    } catch {
      throw UNSURE();
    }
    const got = payments.find((p) => p.status === "captured");
    if (got) {
      const out = await applyQrPayment({ orderId, qrId, paymentId: got.id, amountPaise: got.amountPaise, now });
      if (out === "PAID" || out === "DUPLICATE") return { state: "PAID" };
      return { state: cur === "EXPIRED" ? "EXPIRED" : "WAITING", review: true };
    }
  }
  const final: QrState = remote.closeReason === "expired" || cur === "EXPIRED" ? "EXPIRED" : "CLOSED";
  await setUnsettled(orderId, qrId, final, now);
  return { state: final };
}

/** POST qr/cancel: closes the QR so the rider can take cash. A QR that was already paid answers PAID. */
export async function cancelQr(partner: RiderPartner, orderIdRaw: string, now = Date.now()) {
  const orderId = checkOrderId(orderIdRaw);
  const { order, overlay } = await peek(orderId);
  if (!order) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  const access = planQrAccess(order, overlay, partner.id);
  if (!access.ok) reject(access);
  if (!qrOf(order)) return { state: "NONE" as const };
  const out = await closeAndSettle(orderId, now);
  if (out.review) throw REVIEW();
  return { state: out.state };
}

export type ApplyOutcome = "PAID" | "DUPLICATE" | "IGNORED" | "ANOMALY";

/**
 * A captured payment on a QR (from the webhook, or found when the rider cancels). Exact amount and the stored QR id are
 * required. Idempotent by payment id. Never touches the rider's cash records.
 */
export async function applyQrPayment(input: { orderId: string; qrId: string; paymentId: string; amountPaise: number; now: number }): Promise<ApplyOutcome> {
  const { orderId, qrId, paymentId, amountPaise, now } = input;
  return db().runTransaction(async (tx): Promise<ApplyOutcome> => {
    const { ref, order } = await readOrder(tx, orderId);
    const plan = planQrPayment(order, qrId, paymentId, amountPaise);
    if (plan.kind === "IGNORE") return "IGNORED";
    if (plan.kind === "DUPLICATE") return "DUPLICATE";
    const o = order as Doc;
    if (plan.kind === "ANOMALY") {
      const anomaly = { reason: plan.reason, paymentId, qrId, receivedPaise: amountPaise, expectedPaise: Number((o.codQr as Doc).amountPaise), at: now };
      tx.update(ref, {
        codQrAnomaly: anomaly,
        needsReview: true,
        needsReviewReason: `UPI QR payment needs review (${plan.reason})`,
        updatedAt: now,
        events: [...eventsOf(o), { at: now, actor: "Payment provider", event: `UPI QR payment needs staff review (${plan.reason})` }],
      });
      tx.set(audit().doc(), { actor: "system", orderId, partnerId: str(o.deliveryPartnerId), action: "QR_PAYMENT_ANOMALY", from: str(o.status), to: str(o.status), ...anomaly });
      return "ANOMALY";
    }
    tx.update(ref, {
      "payment.status": "PAID",
      "payment.method": "UPI_QR",
      "payment.paymentId": paymentId,
      "payment.paidAt": now,
      transactionId: paymentId,
      "codQr.state": "PAID",
      "codQr.paymentId": paymentId,
      "codQr.paidAt": now,
      updatedAt: now,
      events: [...eventsOf(o), { at: now, actor: "Payment provider", event: "Paid by UPI QR at the door" }],
    });
    tx.set(audit().doc(), { at: now, actor: "system", orderId, partnerId: str(o.deliveryPartnerId), action: "QR_PAID", from: str(o.status), to: str(o.status), qrId, paymentId, amountPaise });
    return "PAID";
  });
}

/**
 * Webhook entry for qr_code.credited and payment.captured. For payment.captured the event carries no QR id, so the
 * payment is looked up in the stored QR's payments at Razorpay first. A Razorpay API failure throws (the webhook
 * answers 500 and Razorpay retries).
 */
export async function handleQrWebhook(facts: { orderId: string; qrId: string; paymentId: string; amountPaise: number; captured: boolean }, now = Date.now()): Promise<ApplyOutcome> {
  if (!facts.captured) return "IGNORED";
  let qrId = facts.qrId;
  let amountPaise = facts.amountPaise;
  if (!qrId) {
    const { order } = await peek(facts.orderId);
    const q = order ? qrOf(order) : null;
    if (!q) return "IGNORED";
    const found = (await listUpiQrPayments(str(q.id))).find((p) => p.id === facts.paymentId && p.status === "captured");
    if (!found) return "IGNORED";
    qrId = str(q.id);
    amountPaise = found.amountPaise;
  }
  return applyQrPayment({ orderId: facts.orderId, qrId, paymentId: facts.paymentId, amountPaise, now });
}

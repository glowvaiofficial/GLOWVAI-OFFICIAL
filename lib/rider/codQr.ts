// Cash on delivery paid by a dynamic UPI QR at the door. Pure rules only (no Firebase, no network), so the tests cover the
// exact decisions the routes and the Razorpay webhook apply inside their transactions.
//
// The order carries `codQr { id, amountPaise, state, createdAt, expiresAt, imageUrl, paymentId?, paidAt? }` and
// `codQrCreations` (how many QR codes were made for it). The amount always comes from the stored order total.

import { cashTotal, isAssignedTo, isCancelled, OUT, splitOf, type Doc, type Rejection } from "./rules";

export type QrState = "WAITING" | "PAID" | "CLOSED" | "EXPIRED";
export type QrViewState = QrState | "NONE";

export const QR_TTL_MS = 10 * 60_000;
export const QR_MAX_PER_ORDER = 5;
/** A creation that started less than this long ago blocks a second one (a double tap). */
export const QR_CREATE_LOCK_MS = 20_000;
/** A QR that is past its expiry stays "payable" for this long, for a payment that was in flight. */
export const QR_EXPIRY_GRACE_MS = 15_000;

const str = (v: unknown) => (typeof v === "string" ? v : "");
const reject = (code: string, status: number, message: string): Rejection => ({ ok: false, code, status, message });

export function qrOf(order: Doc): Doc | null {
  const q = order.codQr;
  return q && typeof q === "object" && !Array.isArray(q) && str((q as Doc).id) ? (q as Doc) : null;
}

/** The amount in paise, from the stored order total (whole rupees). Null when the order has no usable total. */
export function qrAmountPaise(order: Doc): number | null {
  // After a split, the QR is for the rest only (the cash part is already in the rider's hand).
  const split = splitOf(order);
  const total = split ? split.qrRupees : cashTotal(order);
  return total === null ? null : total * 100;
}

/** The state the rider sees: a WAITING QR past its expiry is EXPIRED. */
export function qrViewState(order: Doc, now: number): QrViewState {
  const q = qrOf(order);
  if (!q) return "NONE";
  const state = str(q.state);
  if (state === "PAID" || state === "CLOSED" || state === "EXPIRED") return state;
  if (state === "WAITING") return Number(q.expiresAt) > now ? "WAITING" : "EXPIRED";
  return "NONE";
}

/** Raw stored WAITING that is past expiry: the poll route writes EXPIRED once. */
export function qrNeedsExpiry(order: Doc, now: number): boolean {
  const q = qrOf(order);
  return Boolean(q && str(q.state) === "WAITING" && !(Number(q.expiresAt) > now));
}

export const qrPaid = (order: Doc) => qrViewState(order, 0) === "PAID";

export function qrView(order: Doc, now: number) {
  const q = qrOf(order);
  const split = splitOf(order);
  const total = split ? split.qrRupees : cashTotal(order);
  return {
    state: qrViewState(order, now),
    split,
    amountRupees: q ? Number(q.amountPaise) / 100 : total,
    expiresAt: q ? Number(q.expiresAt) || null : null,
  };
}

export type CreatePlan = { ok: true; reuse: Doc | null; amountPaise: number } | Rejection;

/** Rider asks for a QR: who may, for which order, and whether a live one is simply returned again. */
export function planQrCreate(order: Doc, overlay: Doc | null | undefined, partnerId: string, now: number): CreatePlan {
  if (!isAssignedTo(order, partnerId)) return reject("NOT_FOUND", 404, "We could not find that delivery.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  if (str(order.status) !== OUT) return reject("INVALID_STATE", 409, "Start the delivery first.");
  const payment = (order.payment ?? {}) as Doc;
  const method = str(payment.method).toUpperCase();
  if (method !== "COD" && !(method === "UPI_QR" && qrOf(order))) return reject("NOT_COD", 409, "This order is already paid online.");
  if (qrViewState(order, now) === "PAID" || str(payment.status).toUpperCase() === "PAID") return reject("ALREADY_PAID_BY_QR", 409, "This order is already paid.");
  if (order.cashCollectedAt) return reject("ALREADY_RECORDED", 409, "Cash for this order is already recorded.");
  if (!order.riderArrivedAt) return reject("INVALID_STATE", 409, "Mark that you have arrived before you show the QR.");
  const amountPaise = qrAmountPaise(order);
  if (amountPaise === null) return reject("NO_TOTAL", 409, "This order has no total to collect.");
  const q = qrOf(order);
  if (q && qrViewState(order, now) === "WAITING" && Number(q.amountPaise) === amountPaise) return { ok: true, reuse: q, amountPaise };
  const lock = Number(order.codQrCreating) || 0;
  if (lock && now - lock < QR_CREATE_LOCK_MS) return reject("QR_BUSY", 409, "The QR is being made. Wait a few seconds.");
  if ((Number(order.codQrCreations) || 0) >= QR_MAX_PER_ORDER) {
    return reject("QR_LIMIT_REACHED", 409, "No more QR codes can be made for this order. Collect cash or press the problem button.");
  }
  return { ok: true, reuse: null, amountPaise };
}

/** Rider asks for the QR state or cancels it: assigned rider only. */
export function planQrAccess(order: Doc, overlay: Doc | null | undefined, partnerId: string): { ok: true } | Rejection {
  if (!isAssignedTo(order, partnerId)) return reject("NOT_FOUND", 404, "We could not find that delivery.");
  if (isCancelled(order, overlay)) return reject("ORDER_CANCELLED", 409, "This order was cancelled.");
  return { ok: true };
}

export type CashQrGuard = "NONE" | "CLOSE_FIRST" | "PAID";

/** Before cash is recorded: a paid QR forbids it, a QR that may still be paid must be closed first. */
export function cashQrGuard(order: Doc, now: number): CashQrGuard {
  const q = qrOf(order);
  if (!q) return "NONE";
  const state = str(q.state);
  if (state === "PAID") return "PAID";
  if (state === "WAITING") return "CLOSE_FIRST";
  if (state === "EXPIRED" && now - (Number(q.expiresAt) || 0) < QR_EXPIRY_GRACE_MS * 4) return "CLOSE_FIRST";
  return "NONE";
}

/** Cash or QR: is the customer's payment settled so the delivery may complete? */
export function paymentSettled(order: Doc): boolean {
  const payment = (order.payment ?? {}) as Doc;
  const method = str(payment.method).toUpperCase();
  if (method === "ONLINE") return true;
  return Boolean(order.cashCollectedAt) || qrPaid(order);
}

export type WebhookPlan =
  | { kind: "IGNORE"; reason: string }
  | { kind: "DUPLICATE" }
  | { kind: "PAY" }
  | { kind: "ANOMALY"; reason: "AMOUNT_MISMATCH" | "PAID_AFTER_CASH" | "SECOND_PAYMENT" | "ORDER_CANCELLED" };

/**
 * A captured UPI payment for a QR. The money counts only when the QR id is the stored one and the amount is exactly the
 * stored amount. Anything else that carries real money becomes an anomaly for staff (never marked paid).
 */
export function planQrPayment(order: Doc | null, qrId: string, paymentId: string, amountPaise: number): WebhookPlan {
  if (!order) return { kind: "IGNORE", reason: "NO_ORDER" };
  const q = qrOf(order);
  if (!q || str(q.id) !== qrId || !paymentId) return { kind: "IGNORE", reason: "QR_NOT_ON_ORDER" };
  if (str(q.paymentId) === paymentId) return { kind: "DUPLICATE" };
  if (!Number.isInteger(amountPaise) || amountPaise !== Number(q.amountPaise)) return { kind: "ANOMALY", reason: "AMOUNT_MISMATCH" };
  if (str(q.state) === "PAID") return { kind: "ANOMALY", reason: "SECOND_PAYMENT" };
  if (isCancelled(order, null)) return { kind: "ANOMALY", reason: "ORDER_CANCELLED" };
  if (order.cashCollectedAt) return { kind: "ANOMALY", reason: "PAID_AFTER_CASH" };
  return { kind: "PAY" };
}

export const QR_ID_RE = /^qr_[A-Za-z0-9]{6,40}$/;
export const PAYMENT_ID_RE = /^pay_[A-Za-z0-9]{6,40}$/;

/** What the webhook reads out of a qr_code.credited or payment.captured event. Null when it is not about a COD QR. */
export function qrEventFacts(event: { event?: string; payload?: { payment?: { entity?: Doc }; qr_code?: { entity?: Doc } } }) {
  const pay = event.payload?.payment?.entity;
  const qr = event.payload?.qr_code?.entity;
  if (!pay) return null;
  const paymentId = str(pay.id);
  const notes = (qr?.notes ?? pay.notes ?? {}) as Doc;
  const orderId = str(notes.orderId);
  const qrId = qr ? str(qr.id) : "";
  if (!PAYMENT_ID_RE.test(paymentId) || !/^GV-[A-Za-z0-9-]{3,40}$/.test(orderId)) return null;
  if (qr && !QR_ID_RE.test(qrId)) return null;
  return { orderId, qrId, paymentId, amountPaise: Number(pay.amount), captured: str(pay.status) === "captured" };
}

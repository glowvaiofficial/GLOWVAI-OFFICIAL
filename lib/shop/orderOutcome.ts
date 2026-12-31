// What the customer sees after an order ends or is placed: who cancelled it, what happens to the money, and where a refund
// stands. Pure (no server imports), so the order outcome route, the shop screens and the tests use the same rules. The
// wording here is mirrored in the native app (src/features/orders/orderOutcomeRules.ts); keep the two identical.
// Nothing is invented: every value comes from the order document, the admin overlay (admin_orders) or the returns.
import { toMillis, type Doc } from "./orderState";
import { customerPaymentStatus } from "./orderPayment";

export type CancelActor = "customer" | "store" | "glowvai" | "payment" | "unknown";
export type OutcomeKind = "success" | "cancelled" | "rejected" | "unpaid";
export type RefundStage = "requested" | "approved" | "sent" | "completed" | "failed";
export type StepState = "done" | "current" | "todo" | "failed";

export const PAYMENT_WINDOW_TEXT = "30 minutes";

export const CANCEL_ACTOR_TEXT: Record<CancelActor, string> = {
  customer: "You cancelled this order",
  store: "The store could not accept this order",
  glowvai: "GlowVai cancelled this order",
  payment: `The payment was not completed within ${PAYMENT_WINDOW_TEXT}`,
  unknown: "This order was cancelled",
};

// Existing policy copy (terms, section 4: "If you already paid, we refund promptly"). No bank timeline is promised.
export const REFUND_EXPECT_TEXT = "If you already paid, we refund promptly, to the same way you paid. We will update this page as it moves.";
export const COD_NO_PAYMENT_TEXT = "Cash on delivery: nothing was paid, so there is nothing to refund.";
export const UNPAID_NO_CHARGE_TEXT = "Nothing was charged for this order.";

export const REFUND_STEP_LABELS = ["Requested", "Approved", "Sent to bank or UPI", "Completed"] as const;
export const SUCCESS_STEP_LABELS = ["Store accepts", "Packed", "Out for delivery", "Delivered"] as const;

const up = (v: unknown): string => String(v ?? "").toUpperCase();

// Who ended the order. closedUnpaid is set when an unpaid online order was closed (EXPIRED / SUPERSEDED by the system,
// CUSTOMER when the customer cancelled it before paying). cancelledBy is "customer" or "system"; the admin's decision
// (admin_orders fulfilment CANCELLED) and VENDOR_REJECTED are read as well.
export function cancelActorOf(order: Doc, overlay?: Doc | null): CancelActor {
  const closed = up(order.closedUnpaid);
  if (closed === "EXPIRED" || closed === "SUPERSEDED") return "payment";
  const by = String(order.cancelledBy ?? "").toLowerCase();
  if (closed === "CUSTOMER" || by === "customer") return "customer";
  if (up(order.status) === "RETURNED_TO_STORE") return "glowvai";
  if (up(order.status) === "VENDOR_REJECTED" || by === "vendor" || by === "store") return "store";
  if (up(overlay?.fulfilment) === "CANCELLED" || by === "admin" || by === "glowvai" || by === "system") return "glowvai";
  return "unknown";
}

const NO_STORE = /no (partner )?store|no vendor|not (be )?(accepted|available)|nobody accepted|unserviceable/i;

// Rejected: the store declined it, or no store could accept it. Anything else that ended the order is cancelled.
export function outcomeKindOf(order: Doc, overlay?: Doc | null): OutcomeKind {
  const status = up(overlay?.fulfilment) === "CANCELLED" ? "CANCELLED" : up(order.status);
  if (status === "PAYMENT_PENDING") return "unpaid";
  if (status === "VENDOR_REJECTED") return "rejected";
  if (status === "RETURNED_TO_STORE") return "cancelled";
  if (status === "CANCELLED") {
    const actor = cancelActorOf(order, overlay);
    if (actor === "store") return "rejected";
    if (actor !== "customer" && actor !== "payment" && NO_STORE.test(String(order.cancellationReason ?? ""))) return "rejected";
    return "cancelled";
  }
  return "success";
}

export type StepView = { label: string; state: StepState };

// The "what happens next" line: store accepts, packed, out for delivery, delivered. The step the order is at is current.
export function successSteps(status: unknown): StepView[] {
  const s = up(status);
  let at = 0;
  if (s === "VENDOR_ACCEPTED" || s === "ACCEPTED" || s === "CONFIRMED") at = 1;
  else if (s === "PACKED") at = 2;
  else if (s === "DISPATCHED" || s === "OUT_FOR_DELIVERY") at = 3;
  else if (s === "DELIVERED") at = 4;
  return SUCCESS_STEP_LABELS.map((label, i) => ({ label, state: i < at ? "done" : i === at ? "current" : "todo" }));
}

export function refundSteps(stage: RefundStage): StepView[] {
  const at = stage === "requested" ? 0 : stage === "approved" ? 1 : stage === "sent" || stage === "failed" ? 2 : 4;
  return REFUND_STEP_LABELS.map((label, i) => ({
    label,
    state: stage === "failed" && i === 2 ? "failed" : i < at ? "done" : i === at ? "current" : "todo",
  }));
}

export const REFUND_STAGE_TEXT: Record<RefundStage, string> = {
  requested: "Refund requested. The GlowVai team will approve it.",
  approved: "Refund approved. It is being sent.",
  sent: "Refund sent to your bank or UPI.",
  completed: "Refund completed.",
  failed: "The refund could not be sent. The GlowVai team is looking into it. Contact support if you need help.",
};

// "rfnd_AbC123xYz" -> "rfnd_••••3xYz": only the last four characters are shown.
export function maskReference(id: unknown): string | null {
  const s = typeof id === "string" ? id.trim() : "";
  if (s.length < 6) return null;
  const head = s.includes("_") ? s.slice(0, s.indexOf("_") + 1) : "";
  return `${head}••••${s.slice(-4)}`;
}

export interface RefundView {
  // "online": goes back through the payment provider. "cash": a cash order refunded by the GlowVai team.
  mode: "online" | "cash";
  stage: RefundStage;
  amount: number;
  methodLabel: string;
  reference: string | null;
  updatedAt: number | null;
  source: "order" | "return";
  timeline: { at: number | null; label: string }[];
}

export interface OutcomeView {
  orderId: string;
  trackingId: string | null;
  status: string;
  kind: OutcomeKind;
  actor: CancelActor | null;
  reason: string | null;
  endedAt: number | null;
  payment: { method: string; status: string };
  amount: number;
  released: { stock: boolean; coins: number | null };
  refund: RefundView | null;
}

const PAID_STATES = ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"];
const ONLINE_LABEL = "Original payment method";
const MONEY_LABEL = "GlowVai Money";
const CASH_LABEL = "Cash, returned by the GlowVai team";
const asNum = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rupees = (n: number): number => Math.round(n * 100) / 100;

interface Entry {
  status: string;
  amount: number;
  at: number | null;
  updatedAt: number | null;
  ref: unknown;
}

function entriesOf(order: Doc): Entry[] {
  const list = Array.isArray(order.refunds) ? order.refunds : [];
  return list
    .filter((r) => r && typeof r === "object")
    .map((raw) => {
      const r = raw as Doc;
      return { status: up(r.status), amount: asNum(r.amount), at: toMillis(r.at), updatedAt: toMillis(r.updatedAt), ref: r.razorpayRefundId };
    });
}

function cancelTime(order: Doc): number | null {
  const events = Array.isArray(order.events) ? order.events : [];
  let found: number | null = null;
  for (const raw of events) {
    const e = (raw ?? {}) as Doc;
    if (/cancel|closed|reject|declin/i.test(String(e.event ?? ""))) found = toMillis(e.at) ?? found;
  }
  return found ?? toMillis(order.updatedAt);
}

export type ReturnLike = { type?: unknown; status?: unknown; createdAt?: unknown; updatedAt?: unknown; items?: unknown };

// Refund for a delivered order from its return request (staff record the refund as the return moves on). Replacements
// and rejected returns have no refund.
function refundFromReturns(returns: ReturnLike[], method: string): RefundView | null {
  const r = returns.find((x) => up(x.type) === "RETURN" && up(x.status) !== "REJECTED");
  if (!r) return null;
  const status = up(r.status);
  const stage: RefundStage = status === "REFUNDED" || status === "CLOSED" ? "completed" : status === "REQUESTED" ? "requested" : "approved";
  const items = Array.isArray(r.items) ? (r.items as Doc[]) : [];
  const amount = rupees(items.reduce((sum, it) => sum + asNum(it.unitPrice) * asNum(it.quantity), 0));
  const timeline = [{ at: toMillis(r.createdAt), label: "Return requested" }];
  if (stage === "approved") timeline.push({ at: null, label: "Return approved" });
  if (stage === "completed") timeline.push({ at: toMillis(r.updatedAt), label: "Refund recorded by GlowVai" });
  const cod = method === "COD";
  return { mode: cod ? "cash" : "online", stage, amount, methodLabel: cod ? CASH_LABEL : ONLINE_LABEL, reference: null, updatedAt: toMillis(r.updatedAt), source: "return", timeline };
}

export function refundFor(order: Doc, overlay: Doc | null | undefined, returns: ReturnLike[], kind: OutcomeKind): RefundView | null {
  const pay = (order.payment ?? {}) as Doc;
  const method = up(pay.method) || "COD";
  const online = method !== "COD";
  const payStatus = up(customerPaymentStatus(pay.status, overlay));
  const total = asNum(((order.pricing ?? {}) as Doc).grandTotal);
  const ended = kind === "cancelled" || kind === "rejected";
  const endLabel = kind === "rejected" ? "Order rejected" : "Order cancelled";
  const endAt = ended ? cancelTime(order) : null;
  const entries = entriesOf(order);
  const live = entries.filter((e) => e.status !== "FAILED");

  // Kept as GlowVai Money: done in the same moment as the cancellation.
  if (order.refundedTo === "GLOWVAI_MONEY" && entries.length) {
    const e = entries[0];
    return { mode: "online", stage: "completed", amount: rupees(e.amount), methodLabel: MONEY_LABEL, reference: null, updatedAt: e.at, source: "order", timeline: [...(endAt ? [{ at: endAt, label: endLabel }] : []), { at: e.at, label: "Added to your GlowVai Money" }] };
  }
  // Paid wholly with GlowVai Money: it is back in the wallet, and there is no bank refund to wait for.
  const moneyUsed = asNum(((order.pricing ?? {}) as Doc).moneyUsed);
  if (ended && online && total === 0 && moneyUsed > 0) {
    const at = toMillis(order.moneyReleasedAt);
    return { mode: "online", stage: at ? "completed" : "requested", amount: rupees(moneyUsed), methodLabel: MONEY_LABEL, reference: null, updatedAt: at ?? endAt, source: "order", timeline: [{ at: endAt, label: endLabel }, { at: at ?? endAt, label: at ? "Added to your GlowVai Money" : "Refund due" }] };
  }

  if (online && entries.length) {
    const pool = live.length ? live : entries;
    const latest = [...pool].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0];
    const stage: RefundStage = live.length === 0 ? "failed" : latest.status === "PROCESSED" ? "completed" : latest.status === "PENDING" ? "sent" : "requested";
    const timeline: RefundView["timeline"] = endAt ? [{ at: endAt, label: endLabel }] : [];
    for (const e of [...entries].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
      timeline.push({ at: e.at, label: "Refund requested" });
      if (e.status === "PENDING" || e.status === "PROCESSED") timeline.push({ at: e.updatedAt, label: "Sent to your bank or UPI" });
      if (e.status === "PROCESSED") timeline.push({ at: e.updatedAt, label: "Refund completed" });
      if (e.status === "FAILED") timeline.push({ at: e.updatedAt, label: "Refund could not be sent" });
    }
    // Failed tries are the same money tried again, so they are never added together.
    const amount = live.length ? live.reduce((s, e) => s + e.amount, 0) : latest.amount;
    return { mode: "online", stage, amount: rupees(amount), methodLabel: ONLINE_LABEL, reference: maskReference(latest.ref), updatedAt: latest.updatedAt ?? latest.at, source: "order", timeline };
  }
  if (payStatus === "REFUNDED" || payStatus === "PARTIALLY_REFUNDED") {
    const timeline: RefundView["timeline"] = endAt ? [{ at: endAt, label: endLabel }] : [];
    timeline.push({ at: null, label: "Refund completed" });
    return { mode: online ? "online" : "cash", stage: "completed", amount: rupees(total), methodLabel: online ? ONLINE_LABEL : CASH_LABEL, reference: null, updatedAt: toMillis(overlay?.updatedAt) ?? toMillis(order.updatedAt), source: "order", timeline };
  }
  if (ended && online && PAID_STATES.includes(payStatus)) {
    return { mode: "online", stage: "requested", amount: rupees(total), methodLabel: ONLINE_LABEL, reference: null, updatedAt: endAt, source: "order", timeline: [{ at: endAt, label: endLabel }, { at: endAt, label: "Refund due" }] };
  }
  return refundFromReturns(returns, method);
}

export function buildOutcomeView(orderId: string, order: Doc, overlay: Doc | null | undefined, returns: ReturnLike[]): OutcomeView {
  const kind = outcomeKindOf(order, overlay);
  const ended = kind === "cancelled" || kind === "rejected" || kind === "unpaid";
  const status = up(overlay?.fulfilment) === "CANCELLED" ? "CANCELLED" : String(order.status ?? "") || "PLACED";
  const pricing = (order.pricing ?? {}) as Doc;
  const pay = (order.payment ?? {}) as Doc;
  const reservation = (order.stockReservation ?? null) as Doc | null;
  const coinsUsed = asNum(pricing.coinsRedeemed);
  const rawReason = overlay?.cancellationReason ?? order.cancellationReason;
  return {
    orderId,
    trackingId: typeof order.trackingId === "string" ? order.trackingId : null,
    status,
    kind,
    actor: ended ? cancelActorOf(order, overlay) : null,
    reason: ended && typeof rawReason === "string" ? rawReason.trim().slice(0, 200) || null : null,
    endedAt: ended ? cancelTime(order) : null,
    payment: { method: up(pay.method) || "COD", status: customerPaymentStatus(pay.status, overlay) },
    amount: rupees(asNum(pricing.grandTotal)),
    released: { stock: ended && Boolean(reservation?.releasedAt), coins: ended && coinsUsed > 0 && order.coinsReleasedAt ? coinsUsed : null },
    refund: refundFor(order, overlay, returns, kind),
  };
}

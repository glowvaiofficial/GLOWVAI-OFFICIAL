// Which orders and returns are stuck and need a person, and which of them to tell the owner about now. Pure: no server
// imports, so the tests load it directly. The reads and the push live in ./opsAlerts.ts.
//
// The text holds an order id and a reason only: never a name, phone, address or amount.
import { firstRoundOf, offerStartOf } from "../vendor/offerWindow";
import { isUnpaidPending } from "./pendingPayment";
import { toMillis, type Doc } from "./orderState";
import { refundsOf } from "./refunds";

const MIN = 60_000;
const HOUR = 60 * MIN;

/** How long each step may take before it counts as stuck. */
export const STUCK_AFTER = {
  noStore: 5 * MIN,
  packing: 30 * MIN,
  noRider: 15 * MIN,
  pickup: 40 * MIN,
  delivery: 90 * MIN,
  refund: 30 * MIN,
  returnRequest: 24 * HOUR,
  returnRefund: 24 * HOUR,
} as const;

export const REMIND_AFTER_MS = 24 * HOUR;
/** The first alert and two reminders, then silence: the admin panel still counts it. */
export const MAX_SENDS = 3;

export interface StuckItem {
  /** One alert per order and reason, so moving on to a new problem alerts again. */
  key: string;
  id: string;
  reason: string;
  since: number;
  /** What the customer paid, for an order that owes a refund. */
  amount?: number;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const obj = (v: unknown): Doc => (v && typeof v === "object" && !Array.isArray(v) ? (v as Doc) : {});
const at = (...values: unknown[]): number => {
  for (const v of values) {
    const ms = toMillis(v);
    if (ms !== null) return ms;
  }
  return 0;
};

/** The one thing wrong with this order now, or null when it is moving. `overlay` is the admin's own decision on it. */
export function stuckOrder(id: string, order: Doc, overlay: Doc | null | undefined, now: number): StuckItem | null {
  const stuck = stuckStep(id, order, overlay, now);
  if (stuck || ["CANCELLED", "DELIVERED"].includes(str(overlay?.fulfilment).toUpperCase())) return stuck;
  // Moving, but past the time the customer was promised. A morning order has the first hours of the day.
  const promise = obj(order.promise);
  const due = Number(promise.etaAt) || 0;
  const open = ["PLACED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"].includes(str(order.status));
  const grace = promise.mode === "NEXT_MORNING" ? 2 * HOUR : 5 * MIN;
  return open && due > 0 && now - due > grace ? { key: `${id}__late`, id, reason: "later than the promised time", since: due } : null;
}

function stuckStep(id: string, order: Doc, overlay: Doc | null | undefined, now: number): StuckItem | null {
  const item = (kind: string, reason: string, since: number, after = 0): StuckItem | null =>
    since > 0 && now - since > after ? { key: `${id}__${kind}`, id, reason, since } : null;
  const updated = at(order.updatedAt, order.createdAt);

  // Money first. Staff recorded a refund step by hand: it is theirs, unless it failed.
  const refundStep = str(overlay?.refund).toUpperCase();
  const staffHasIt = refundStep !== "" && refundStep !== "NOT_REQUESTED" && refundStep !== "FAILED";
  if (!staffHasIt) {
    if (order.needsReview === true) return item("review", "payment or refund needs a check", at(obj(order.latePayment).updatedAt, updated));
    const refunds = refundsOf(order);
    if (refunds.some((r) => r.status === "FAILED") && !refunds.some((r) => r.status === "PENDING" || r.status === "PROCESSED")) {
      return item("refund-failed", "refund failed", updated);
    }
    // The automatic refund (latePayment) is still being sent by the system. An order paid wholly with GlowVai Money has
    // nothing to refund: the money went back to the wallet when it was cancelled.
    if (obj(order.pricing).grandTotal !== 0 && str(order.status) === "CANCELLED" && str(obj(order.payment).status) === "PAID" && refunds.length === 0) {
      return item("refund", "cancelled after paying, refund not sent", at(obj(order.refundRequested).at, updated), STUCK_AFTER.refund);
    }
  }

  const decided = str(overlay?.fulfilment).toUpperCase();
  if (decided === "CANCELLED" || decided === "DELIVERED") return null;
  if (str(obj(order.deliveryException).status) === "OPEN") return item("exception", "delivery problem reported by the rider", at(obj(order.deliveryException).at, updated));

  switch (str(order.status)) {
    case "PLACED": {
      if (isUnpaidPending(order)) return null;
      const start = offerStartOf(order);
      return start > 0 ? item("no-store", "no store accepted yet, still asking", start, firstRoundOf(order) + STUCK_AFTER.noStore) : null;
    }
    case "VENDOR_REJECTED":
      return item("rejected", "store turned it down", updated);
    case "VENDOR_ACCEPTED":
      return item("packing", "store has not packed it", Math.max(at(order.vendorAcceptedAt, updated), at(order.openingAt)), STUCK_AFTER.packing);
    case "PACKED":
    case "READY_FOR_PICKUP": {
      // A night order packed before opening time is only due in the morning.
      const ready = Math.max(at(order.vendorReadyAt, order.vendorPackedAt, updated), at(order.openingAt));
      return str(order.deliveryPartnerId)
        ? item("pickup", "rider has not picked it up", at(order.assignedAt, ready), STUCK_AFTER.pickup)
        : item("no-rider", "packed, no rider", ready, STUCK_AFTER.noRider);
    }
    case "OUT_FOR_DELIVERY":
      return item("delivery", "out for delivery too long", at(order.outForDeliveryAt, order.pickedUpAt, updated), STUCK_AFTER.delivery);
    case "DELIVERY_FAILED":
      return item("failed", "delivery failed", updated);
    default:
      return null;
  }
}

/** A return or replacement request nobody has answered, or an item that came back with no refund recorded. */
export function stuckReturn(returnId: string, doc: Doc, now: number): StuckItem | null {
  const status = str(doc.status);
  const since = at(doc.updatedAt, doc.createdAt);
  if (since <= 0) return null;
  const id = str(doc.orderId) || returnId;
  if (status === "REQUESTED" && now - since > STUCK_AFTER.returnRequest) {
    return { key: `${returnId}__asked`, id, reason: str(doc.type) === "REPLACEMENT" ? "replacement request not answered" : "return request not answered", since };
  }
  if (status === "RECEIVED" && now - since > STUCK_AFTER.returnRefund) return { key: `${returnId}__back`, id, reason: "item is back, refund not recorded", since };
  return null;
}

export type AlertState = Record<string, { lastSentAt: number; sends: number }>;

export function cleanState(raw: unknown): AlertState {
  const out: AlertState = {};
  for (const [key, v] of Object.entries(obj(raw))) {
    const lastSentAt = Number(obj(v).lastSentAt);
    const sends = Number(obj(v).sends);
    if (lastSentAt > 0 && sends > 0) out[key] = { lastSentAt, sends };
  }
  return out;
}

/** What to tell now (new, or a day since the last word), and the state to keep. Solved items are forgotten. */
export function planAlerts(items: StuckItem[], state: AlertState, now: number): { send: StuckItem[]; next: AlertState; changed: boolean } {
  const send: StuckItem[] = [];
  const next: AlertState = {};
  for (const it of [...items].sort((a, b) => b.since - a.since)) {
    const seen = state[it.key];
    if (!seen || (seen.sends < MAX_SENDS && now - seen.lastSentAt >= REMIND_AFTER_MS)) {
      send.push(it);
      next[it.key] = { lastSentAt: now, sends: (seen?.sends ?? 0) + 1 };
    } else next[it.key] = seen;
  }
  return { send, next, changed: send.length > 0 || Object.keys(state).some((k) => !next[k]) };
}

const LINES = 4;

/** One push for everything new in this run, newest first. */
export function alertText(send: StuckItem[]): { title: string; body: string } {
  const lines = send.slice(0, LINES).map((i) => `${i.id}: ${i.reason}`);
  if (send.length > LINES) lines.push(`and ${send.length - LINES} more in the admin panel`);
  return { title: send.length === 1 ? "1 order needs you" : `${send.length} orders need you`, body: lines.join("\n") };
}

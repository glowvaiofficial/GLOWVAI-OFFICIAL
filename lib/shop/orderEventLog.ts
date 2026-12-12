// The order event log (Phase 3). One record per thing that happens to an order, kept in orderEvents/{orderId}__{type}.
// It sits beside the order's own `events` list and changes nothing about how orders move: it only writes what happened,
// and notes (never blocks) a move the state machine does not allow. Pure: no server imports, so the tests run these rules.
export const ORDER_STATES = ["PAYMENT_PENDING", "PLACED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "VENDOR_REJECTED", "RETURNED_TO_STORE", "DELIVERY_FAILED"] as const;
export type OrderState = (typeof ORDER_STATES)[number];

// Allowed next states (PHASE-1-ARCHITECTURE.md section 5), plus the real moves seen in production: a packed order may go
// straight to out for delivery (the rider's pickup code) and a failed delivery returns to the store.
const NEXT: Readonly<Record<string, readonly string[]>> = {
  PAYMENT_PENDING: ["PLACED", "CANCELLED"],
  PLACED: ["VENDOR_ACCEPTED", "CANCELLED", "VENDOR_REJECTED"],
  VENDOR_ACCEPTED: ["PACKED", "CANCELLED"],
  PACKED: ["READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "CANCELLED"],
  READY_FOR_PICKUP: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "RETURNED_TO_STORE", "DELIVERY_FAILED", "CANCELLED"],
  DELIVERY_FAILED: ["RETURNED_TO_STORE", "OUT_FOR_DELIVERY", "CANCELLED"],
};

/** True when moving an order from one state to the next is allowed. A first event (no earlier state) may only start an order. */
export function isLegalTransition(from: string | null, to: string): boolean {
  if (from === null) return to === "PLACED" || to === "PAYMENT_PENDING";
  if (from === to) return true; // a repeat is harmless
  return (NEXT[from] ?? []).includes(to);
}

// What the shop's order events (lib/shop/orderEventRules.ts) mean in the log. Some are states, some are moments inside a state.
export const EVENT_LOG: Readonly<Record<string, { type: string; to: OrderState | null }>> = {
  placed: { type: "ORDER_PLACED", to: "PLACED" },
  accepted: { type: "VENDOR_ACCEPTED", to: "VENDOR_ACCEPTED" },
  packed: { type: "ORDER_PACKED", to: "PACKED" },
  out_for_delivery: { type: "OUT_FOR_DELIVERY", to: "OUT_FOR_DELIVERY" },
  rider_assigned: { type: "DELIVERY_PARTNER_ASSIGNED", to: null },
  departed: { type: "RIDER_DEPARTED", to: null },
  arrived: { type: "RIDER_ARRIVED", to: null },
  delivered: { type: "DELIVERY_COMPLETED", to: "DELIVERED" },
  rejected: { type: "VENDOR_REJECTED", to: "VENDOR_REJECTED" },
  cancelled: { type: "ORDER_CANCELLED", to: "CANCELLED" },
  delivery_failed: { type: "DELIVERY_FAILED", to: "DELIVERY_FAILED" },
  refund_initiated: { type: "REFUND_INITIATED", to: null },
  refund_completed: { type: "REFUND_COMPLETED", to: null },
};

export interface OrderEventRecord {
  orderId: string;
  type: string;
  /** The state after this event, or null for a moment that does not change the state. */
  to: string | null;
  /** The state before it (the last state logged for the order), or null for the first. */
  from: string | null;
  actor: string;
  at: number;
  legal: boolean;
}

/** One record per (order, type): a repeat gets the same id and overwrites itself, so the log never doubles. */
export const eventIdOf = (orderId: string, type: string): string => `${orderId}__${type}`;

export function buildRecord(orderId: string, type: string, to: string | null, head: string | null, actor: string, at: number): OrderEventRecord {
  return { orderId, type, to, from: head, actor, at, legal: to === null ? true : isLegalTransition(head, to) };
}

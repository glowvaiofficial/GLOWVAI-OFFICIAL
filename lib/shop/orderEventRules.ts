// Pure rules for order notifications: which event a status means and which events an order's current state calls for.
// One table, so the cancel route, the vendor and rider routes, the refund paths and the catch-up on read all produce the
// same notification. No server imports.
import { refundsOf } from "./refunds";
import { customerStatus, toMillis, type Doc } from "./orderState";
import type { NotificationType } from "./notifications/templates";

export type OrderEvent =
  | "placed"
  | "accepted"
  | "packed"
  | "out_for_delivery"
  | "departed"
  | "arrived"
  | "delivered"
  | "rejected"
  | "cancelled"
  | "refund_initiated"
  | "refund_completed"
  | "delivery_failed";

export const EVENT_TYPE: Readonly<Record<OrderEvent, NotificationType>> = {
  placed: "order_placed",
  accepted: "store_accepted",
  packed: "order_packed",
  out_for_delivery: "out_for_delivery",
  departed: "rider_on_the_way",
  arrived: "tracking_arrived",
  delivered: "order_delivered",
  rejected: "order_rejected",
  cancelled: "order_cancelled",
  refund_initiated: "refund_initiated",
  refund_completed: "refund_completed",
  delivery_failed: "delivery_failed",
};

// Catch-up only for orders that changed recently, so opening an old order never produces a stale notification.
export const CATCH_UP_WINDOW_MS = 48 * 60 * 60 * 1000;

const STATUS_EVENT: Readonly<Record<string, OrderEvent>> = {
  PLACED: "placed",
  CONFIRMED: "placed",
  VENDOR_ACCEPTED: "accepted",
  PACKED: "packed",
  READY_FOR_PICKUP: "packed",
  OUT_FOR_DELIVERY: "out_for_delivery",
  DELIVERED: "delivered",
  VENDOR_REJECTED: "rejected",
  CANCELLED: "cancelled",
  DELIVERY_FAILED: "delivery_failed",
  RETURNED_TO_STORE: "cancelled",
};

// The events an order's current state calls for. Sent once each (the claim makes a repeat a no-op).
export function eventsForOrder(order: Doc, overlay: Doc | null | undefined, now: number): OrderEvent[] {
  const changedAt = toMillis(order.updatedAt) ?? toMillis(order.deliveredAt) ?? toMillis(order.createdAt);
  if (changedAt === null || now - changedAt > CATCH_UP_WINDOW_MS) return [];
  const out: OrderEvent[] = [];
  const status = customerStatus(order, overlay).toUpperCase();
  const main = STATUS_EVENT[status];
  if (main) out.push(main);
  if (status === "OUT_FOR_DELIVERY" && toMillis(order.riderDepartedAt) !== null) out.push("departed");
  if (status === "OUT_FOR_DELIVERY" && toMillis(order.riderArrivedAt) !== null) out.push("arrived");
  const refunds = refundsOf(order).filter((r) => r.status !== "FAILED");
  if (refunds.length > 0) out.push(refunds.every((r) => r.status === "PROCESSED") ? "refund_completed" : "refund_initiated");
  return out;
}

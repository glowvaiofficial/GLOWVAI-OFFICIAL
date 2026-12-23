// Pure rule for closing orders no store accepted. No server imports, so tests can load it.
import { refundsOf } from "./refunds";
import { offerCloseOf, offerStartOf } from "../vendor/offerWindow";

type Doc = Record<string, unknown>;

/** Paid online in full and nothing sent back yet: the whole amount can be refunded when the order is closed. */
export function isPaidOnline(order: Doc): boolean {
  const p = (order.payment ?? {}) as Doc;
  return p.method === "ONLINE" && p.status === "PAID" && typeof p.paymentId === "string" && p.paymentId !== "" && refundsOf(order).length === 0;
}

/** True when this order has waited for a store past its offer window and may be closed by the system: a cash order, or a paid online order (refunded in full). */
export function isExpiredUnaccepted(order: Doc | undefined, now: number): boolean {
  if (!order || order.status !== "PLACED") return false;
  if (typeof order.vendorId === "string" && order.vendorId) return false;
  if (order.subscriptionId) return false;
  if (String((order.payment as { method?: unknown } | undefined)?.method ?? "") !== "COD" && !isPaidOnline(order)) return false;
  // Staff sent it to one store: that store may still accept until targetUntil (lib/vendor/orders.ts offerBlock).
  const dispatch = (order.dispatch ?? {}) as Doc;
  if (dispatch.targetVendorUid && Number(dispatch.targetUntil) > now) return false;
  const offeredAt = offerStartOf(order);
  return offeredAt > 0 && now - offeredAt > offerCloseOf(order);
}

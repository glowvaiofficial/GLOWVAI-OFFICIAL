// Pure rule for closing orders no store accepted. No server imports, so tests can load it.
import { offerCloseOf, offerStartOf } from "../vendor/offerWindow";

type Doc = Record<string, unknown>;

/** True when this order has waited for a store past its offer window and may be closed by the system. */
export function isExpiredUnaccepted(order: Doc | undefined, now: number): boolean {
  if (!order || order.status !== "PLACED") return false;
  if (typeof order.vendorId === "string" && order.vendorId) return false;
  if (order.subscriptionId) return false;
  if (String((order.payment as { method?: unknown } | undefined)?.method ?? "") !== "COD") return false;
  // Staff sent it to one store: that store may still accept until targetUntil (lib/vendor/orders.ts offerBlock).
  const dispatch = (order.dispatch ?? {}) as Doc;
  if (dispatch.targetVendorUid && Number(dispatch.targetUntil) > now) return false;
  const offeredAt = offerStartOf(order);
  return offeredAt > 0 && now - offeredAt > offerCloseOf(order);
}

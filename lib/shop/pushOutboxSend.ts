import "server-only";
import { notifyVendorOfferRetry, notifyVendorMessageRetry } from "@/lib/vendor/notify";
import { notifyRiderOfferRetry, notifyRiderMessageRetry } from "@/lib/rider/dispatch/notify";
import { offerStatus } from "@/lib/rider/dispatch/logic";
import { db } from "./server";
import type { OutboxItem } from "./pushOutboxRules";

/** Sends one queued push again. True when it reached at least one device. Offers whose time has run out are not sent. */
export async function retryQueuedPush(item: OutboxItem, now: number): Promise<boolean> {
  if (item.kind === "vendor_offer") return (await notifyVendorOfferRetry(item.targetId, item.orderId)).sent > 0;
  if (item.kind === "vendor_message" && item.message) return (await notifyVendorMessageRetry(item.targetId, item.orderId, item.message)).sent > 0;
  if (item.kind === "rider_offer" && item.view) {
    if (item.view.expiresAt <= now) return false;
    // Taken, cancelled or passed on meanwhile: no alert for an order this rider can no longer have.
    const [order, overlay] = await db().getAll(db().collection("orders").doc(item.orderId), db().collection("admin_orders").doc(item.orderId));
    if (!order.exists || !offerStatus(order.data() ?? {}, overlay.data() ?? null, item.targetId, now).ok) return false;
    return (await notifyRiderOfferRetry(item.targetId, item.view)).sent > 0;
  }
  if (item.kind === "rider_message" && item.message) return (await notifyRiderMessageRetry(item.targetId, item.orderId, item.message)).sent > 0;
  return false;
}

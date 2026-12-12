// Fixed-text pushes to the store and the rider of an order (the customer's are in notifications/templates.ts). No names,
// phones, addresses or amounts, so nothing private shows on a lock screen. Every function never throws.
import "server-only";
import { db } from "./server";
import { notifyVendorMessage } from "@/lib/vendor/notify";
import { notifyRiderMessage } from "@/lib/rider/dispatch/notify";

const STORE_CHANNEL = "order-updates";
const RIDER_CHANNEL = "delivery-offers";

export const STORE_TEXT = {
  cancelled: { title: "Order cancelled", body: "The customer cancelled an order your store had accepted. Open the app to see it." },
  rider_coming: { title: "Delivery partner is coming", body: "A delivery partner accepted the pickup. Keep the order and the pickup code ready." },
  delivered: { title: "Order delivered", body: "An order from your store was delivered." },
} as const;

export const RIDER_TEXT = {
  ready: { title: "Order is ready", body: "The store marked your pickup as ready. Head to the store." },
  cancelled: { title: "Delivery cancelled", body: "This delivery was cancelled. Open the app to see your deliveries." },
} as const;

export type StoreKind = keyof typeof STORE_TEXT;
export type RiderKind = keyof typeof RIDER_TEXT;

async function orderOf(orderId: string): Promise<Record<string, unknown> | null> {
  try {
    const snap = await db().collection("orders").doc(orderId).get();
    return snap.exists ? (snap.data() as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function notifyStoreOfOrder(orderId: string, kind: StoreKind): Promise<void> {
  const o = await orderOf(orderId);
  const uid = typeof o?.vendorUid === "string" ? o.vendorUid : "";
  if (!uid) return;
  const t = STORE_TEXT[kind];
  await notifyVendorMessage(uid, orderId, { title: t.title, body: t.body, data: { type: `vendor_${kind}`, orderId, channelId: STORE_CHANNEL } });
}

export async function notifyRiderOfOrder(orderId: string, kind: RiderKind): Promise<void> {
  const o = await orderOf(orderId);
  const id = typeof o?.deliveryPartnerId === "string" ? o.deliveryPartnerId : "";
  if (!id) return;
  const t = RIDER_TEXT[kind];
  await notifyRiderMessage(id, orderId, { title: t.title, body: t.body, data: { type: `rider_${kind}`, orderId, channelId: RIDER_CHANNEL } });
}

// Fixed-text pushes to the store and the rider of an order (the customer's are in notifications/templates.ts). No names,
// phones, addresses or amounts, so nothing private shows on a lock screen. Every function never throws.
import "server-only";
import { db } from "./server";
import { notifyVendorMessage } from "@/lib/vendor/notify";
import { notifyRiderMessage } from "@/lib/rider/dispatch/notify";
import { RIDER_PUSH_CHANNEL } from "@/lib/rider/dispatch/push";

// The vendor app creates both channels on start; the loud one is for orders that need action now.
const STORE_LOUD_CHANNEL = "new-orders";
const STORE_QUIET_CHANNEL = "order-updates";
const RIDER_CHANNEL = RIDER_PUSH_CHANNEL;

export const STORE_TEXT = {
  cancelled: { title: "Order cancelled", body: "The customer cancelled an order your store had accepted. Open the app to see it." },
  staff_cancelled: { title: "Order cancelled by GlowVai", body: "GlowVai cancelled an order your store had accepted. Do not hand it over. Open the app to see it." },
  taken_back: { title: "Order moved to another store", body: "GlowVai took back an order your store had accepted. Do not pack it or hand it over." },
  returned: { title: "Order returned to your store", body: "The delivery did not work and GlowVai is returning this order to your store. Open the app to see it." },
  rider_coming: { title: "Delivery partner is coming", body: "A delivery partner accepted the pickup. Keep the order and the pickup code ready." },
  items_added: { title: "Customer added an item", body: "An order you are packing has more items now. Open the app and check the list before you pack." },
  delivered: { title: "Order delivered", body: "An order from your store was delivered." },
} as const;

export const RIDER_TEXT = {
  assigned: { title: "New delivery for you", body: "GlowVai gave you a delivery. Open the app to see the pickup." },
  ready: { title: "Order is ready", body: "The store marked your pickup as ready. Head to the store." },
  returned: { title: "Return the order to the store", body: "GlowVai ended this delivery. Take the parcel back to the store. Open the app to see it." },
  address_changed: { title: "Delivery address corrected", body: "GlowVai corrected the delivery details of an order you have. Open the app and check it before you go." },
  cancelled: { title: "Delivery cancelled", body: "This delivery was cancelled. Open the app to see your deliveries." },
} as const;

// The apps already know these push types; a new kind of ending travels under the closest one.
const PUSH_TYPE: Record<string, string> = { assigned: "ready", staff_cancelled: "cancelled", returned: "cancelled", taken_back: "cancelled" };
const pushType = (kind: string) => PUSH_TYPE[kind] ?? kind;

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
  if (uid) await sendToStore(uid, orderId, kind);
}

/** For an order that no longer names its store (staff took it back): the caller says who had it. */
export const notifyStoreTakenBack = (uid: string, orderId: string): Promise<void> => sendToStore(uid, orderId, "taken_back");

async function sendToStore(uid: string, orderId: string, kind: StoreKind): Promise<void> {
  const t = STORE_TEXT[kind];
  await notifyVendorMessage(uid, orderId, { title: t.title, body: t.body, data: { type: `vendor_${pushType(kind)}`, orderId, channelId: kind === "delivered" ? STORE_QUIET_CHANNEL : STORE_LOUD_CHANNEL } });
}

export async function notifyRiderOfOrder(orderId: string, kind: RiderKind): Promise<void> {
  const o = await orderOf(orderId);
  const id = typeof o?.deliveryPartnerId === "string" ? o.deliveryPartnerId : "";
  if (id) await sendToRider(id, orderId, kind);
}

/** For an order that no longer names its rider (the store gave it back): the caller says who had it. */
export const notifyRiderCancelled = (partnerId: string, orderId: string): Promise<void> => sendToRider(partnerId, orderId, "cancelled");

export const notifyRiderAddressChanged = (partnerId: string, orderId: string): Promise<void> => sendToRider(partnerId, orderId, "address_changed");

async function sendToRider(partnerId: string, orderId: string, kind: RiderKind): Promise<void> {
  const t = RIDER_TEXT[kind];
  await notifyRiderMessage(partnerId, orderId, { title: t.title, body: t.body, data: { type: `rider_${pushType(kind)}`, orderId, channelId: RIDER_CHANNEL } });
}

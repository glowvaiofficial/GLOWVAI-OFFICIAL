// Writes order notifications to the customer's inbox, once per (customer, event, order). Every path that changes an
// order calls notifyOrderEvent, so the wording is the same everywhere (the copy lives in notifications/templates.ts).
// Nothing here throws: a notification must never decide the outcome of the order action around it.
import { logOrderEvent } from "./orderEventLogStore";
import "server-only";
import { db } from "./server";
import { notifyCustomer } from "./notify";
import { claimNotification, releaseNotificationClaim } from "./notifyStore";
import { notifyOnce } from "./internalNotify";
import { EVENT_TYPE, eventsForOrder, type OrderEvent } from "./orderEventRules";
import type { Doc } from "./orderState";
import { onOrderEvent } from "@/lib/refundProgram/store";

export async function notifyOrderEvent(uid: unknown, event: OrderEvent, orderId: string): Promise<void> {
  if (typeof uid !== "string" || !uid || !orderId) return;
  await logOrderEvent(orderId, event); // the order event log (never throws, never blocks)
  try {
    await notifyOnce(
      { claim: (u, id) => claimNotification(u, id, Date.now()), release: releaseNotificationClaim },
      notifyCustomer,
      { uid, type: EVENT_TYPE[event], relatedId: orderId },
    );
  } catch (err) {
    console.error("[order-notify] failed", { event, code: String((err as { code?: unknown })?.code ?? "unknown") });
  }
  await onOrderEvent(db(), orderId, event); // the Refund Program of this order, if it has one (never throws)
}

// For paths that only know the order id (vendor and rider routes, webhooks): reads the owner, then notifies.
export async function notifyOrderEventById(orderId: string, event: OrderEvent): Promise<void> {
  try {
    const snap = await db().collection("orders").doc(orderId).get();
    await notifyOrderEvent((snap.data() as Doc | undefined)?.userId, event, orderId);
  } catch (err) {
    console.error("[order-notify] lookup failed", { event, code: String((err as { code?: unknown })?.code ?? "unknown") });
  }
}

// Catch-up: sends whatever the order's current state calls for and was not sent yet. Covers changes made by the admin
// console or any path that cannot call notifyOrderEvent. Called when the customer opens the order.
export async function syncOrderNotifications(orderId: string, order: Doc, overlay: Doc | null | undefined): Promise<void> {
  for (const event of eventsForOrder(order, overlay, Date.now())) await notifyOrderEvent(order.userId, event, orderId);
}

// Sends the order notification after the answer has gone back to the app, so a slow push never holds up the vendor or the
// rider. Outside a request (tests, scripts) it simply waits for the send. Never throws.
export async function notifyOrderEventDeferred(orderId: string, event: OrderEvent): Promise<void> {
  try {
    const { after } = await import("next/server");
    after(() => notifyOrderEventById(orderId, event));
  } catch {
    await notifyOrderEventById(orderId, event);
  }
}

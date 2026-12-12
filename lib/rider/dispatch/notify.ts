// Tells riders about a delivery offer. Server only. Never throws: a failed push must never fail the vendor's "ready" action or a
// rider's poll. Modelled on lib/vendor/notify.ts. Without FIREBASE_SERVICE_ACCOUNT_JSON nothing is sent and nothing fails.
import "server-only";
import { db, messaging } from "@/lib/shop/server";
import { sendExpoBatch } from "@/lib/shop/notifications/expoSend";
import { sendOfferBySender, type OfferMessage, type OfferSendReport } from "@/lib/vendor/push";
import { enqueueFailedPush } from "@/lib/shop/pushOutbox";
import { notifyRiderOfferWith, RIDER_PUSH_CHANNEL, type RiderPushDeps, type RiderPushResult } from "./push";
import { RIDER_PUSH_TOKEN_MAX, type OfferView } from "./logic";

const INVALID_TOKEN_CODES = new Set(["messaging/invalid-registration-token", "messaging/registration-token-not-registered"]);

// FCM tokens: notification plus data, high priority, the delivery-offers channel, one visible message per order.
async function sendFcm(tokens: string[], message: OfferMessage): Promise<OfferSendReport> {
  const orderId = message.data.orderId ?? "";
  const res = await messaging().sendEachForMulticast({
    tokens,
    notification: { title: message.title, body: message.body },
    data: message.data,
    android: { priority: "high", collapseKey: orderId, notification: { channelId: RIDER_PUSH_CHANNEL, tag: orderId } },
    apns: { headers: { "apns-priority": "10", "apns-collapse-id": orderId.slice(0, 64) } },
  });
  const invalidIndexes: number[] = [];
  res.responses.forEach((r, i) => {
    if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) invalidIndexes.push(i);
  });
  return { successCount: res.successCount, failureCount: res.failureCount, invalidIndexes };
}

async function sendExpo(tokens: string[], message: OfferMessage): Promise<OfferSendReport> {
  const r = await sendExpoBatch(tokens, { ...message.data, title: message.title, body: message.body });
  return { successCount: r.sent, failureCount: r.failed, invalidIndexes: r.invalidIndexes };
}

const col = (partnerId: string) => db().collection("deliveryPartners").doc(partnerId).collection("pushTokens");

const liveDeps: RiderPushDeps = {
  async loadTokens(partnerId) {
    const snap = await col(partnerId).limit(RIDER_PUSH_TOKEN_MAX).get();
    return snap.docs.map((d) => {
      const t = d.get("tokenType");
      return { id: d.id, token: String(d.get("token") ?? ""), tokenType: t === "EXPO" ? "EXPO" : t === "FCM_APP" ? "FCM_APP" : "FCM" };
    });
  },
  async send(tokens, message, tokenTypes) {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return { successCount: 0, failureCount: 0, invalidIndexes: [] };
    return sendOfferBySender(tokens, tokenTypes, message, { FCM: sendFcm, EXPO: sendExpo });
  },
  async removeTokens(partnerId, ids) {
    const batch = db().batch();
    for (const id of ids) batch.delete(col(partnerId).doc(id));
    await batch.commit();
  },
  log(message, code) {
    console.error(`[rider-notify] ${message}`, code ?? "");
  },
};

/** Sends a fixed-text message about one delivery to a rider (order ready, delivery cancelled). Never throws. */
export async function notifyRiderMessage(partnerId: string, orderId: string, message: { title: string; body: string; data: Record<string, string> }): Promise<RiderPushResult> {
  const r = await notifyRiderMessageRetry(partnerId, orderId, message);
  await enqueueFailedPush(r, { kind: "rider_message", targetId: partnerId, orderId, message, view: null });
  return r;
}

/** The same send without queueing (used by the retry queue itself). */
export async function notifyRiderMessageRetry(partnerId: string, orderId: string, message: { title: string; body: string; data: Record<string, string> }): Promise<RiderPushResult> {
  try {
    return await notifyRiderOfferWith(liveDeps, partnerId, { payment: { method: "COD", amountToCollect: null }, distanceKm: 0, orderId, expiresAt: 0 }, message);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/** Tells one rider the customer wrote in the delivery chat. Fixed text, no message content. Never throws. */
export async function notifyRiderChat(partnerId: string, orderId: string): Promise<RiderPushResult> {
  try {
    return await notifyRiderOfferWith(liveDeps, partnerId, { payment: { method: "COD", amountToCollect: null }, distanceKm: 0, orderId, expiresAt: 0 }, {
      title: "New message",
      body: "The customer sent you a message about this delivery.",
      data: { type: "rider_chat", orderId, channelId: RIDER_PUSH_CHANNEL },
    });
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/** Pushes "new delivery nearby" to one rider's devices. Never throws. */
export async function notifyRiderOffer(partnerId: string, view: Pick<OfferView, "payment" | "distanceKm" | "orderId" | "expiresAt">): Promise<RiderPushResult> {
  const r = await notifyRiderOfferRetry(partnerId, view);
  await enqueueFailedPush(r, { kind: "rider_offer", targetId: partnerId, orderId: view.orderId, message: null, view: { payment: view.payment, distanceKm: view.distanceKm, orderId: view.orderId, expiresAt: view.expiresAt } });
  return r;
}

/** The same send without queueing (used by the retry queue itself). */
export async function notifyRiderOfferRetry(partnerId: string, view: Pick<OfferView, "payment" | "distanceKm" | "orderId" | "expiresAt">): Promise<RiderPushResult> {
  try {
    return await notifyRiderOfferWith(liveDeps, partnerId, view);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

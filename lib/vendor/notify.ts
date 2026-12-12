// Tells vendors that a new order is waiting for them (an offer). Server only. Never throws: a failed push must never
// fail the checkout or the payment webhook that called it. Failures are logged with a short code only.
//
// HOW TO USE (shop routes):
//   await notifyOfferPool(db(), orderId, pincode);   // after an order becomes PLACED (COD, or payment confirmed)
//   await notifyVendorOffer(vendorUid, orderId);     // one store
//
// Sending needs the Admin SDK credentials (FIREBASE_SERVICE_ACCOUNT_JSON). Without them nothing is sent and nothing fails.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { db, messaging } from "@/lib/shop/server";
import { OFFER_PUSH_FRESHNESS_MS } from "./orders";
import { sendExpoBatch } from "@/lib/shop/notifications/expoSend";
import { PUSH_TOKEN_MAX, notifyVendorOfferWith, sendOfferBySender, type OfferMessage, type OfferPushDeps, type OfferPushResult, type OfferSendReport } from "./push";
import { ordersWithStock } from "./offerStock";
import { loadVendor, operatorOf } from "./store";

/** Most stores one order is offered to by push at once (the offer pool is capped the same way on the app side). */
export const OFFER_POOL_PUSH_LIMIT = 10;

/** The Android channel a new-order push is sent to: 'new-orders' (max importance, strong vibration) is created by the vendor app on start; older builds fall back. */
export const VENDOR_PUSH_CHANNEL = "new-orders";

const INVALID_TOKEN_CODES = new Set(["messaging/invalid-registration-token", "messaging/registration-token-not-registered"]);

// FCM tokens (the vendor web and Android app). Notification plus data, so the vendor app shows it.
async function sendFcmOffer(tokens: string[], message: OfferMessage): Promise<OfferSendReport> {
  const res = await messaging().sendEachForMulticast({
    tokens,
    notification: { title: message.title, body: message.body },
    data: message.data,
    // High priority and a high-importance channel, so a new order pops up on the screen even when the app is closed.
    // (Without a channel Android files it under the quiet default one and nothing shows.)
    android: { priority: "high", notification: { channelId: message.data.channelId || VENDOR_PUSH_CHANNEL, sound: "default" } },
  });
  const invalidIndexes: number[] = [];
  res.responses.forEach((r, i) => {
    if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) invalidIndexes.push(i);
  });
  return { successCount: res.successCount, failureCount: res.failureCount, invalidIndexes };
}

// EXPO tokens (the vendor app on Expo). The same Expo sender the customer app uses; title and body travel in the data too,
// because the Expo request carries them in its data field.
async function sendExpoOffer(tokens: string[], message: OfferMessage): Promise<OfferSendReport> {
  const report = await sendExpoBatch(tokens, { ...message.data, title: message.title, body: message.body });
  return { successCount: report.sent, failureCount: report.failed, invalidIndexes: report.invalidIndexes };
}

const liveDeps: OfferPushDeps = {
  async loadTokens(vendorUid) {
    const snap = await db().collection("vendors").doc(vendorUid).collection("pushTokens").limit(PUSH_TOKEN_MAX).get();
    return snap.docs.map((d) => ({
      id: d.id,
      token: String(d.get("token") ?? ""),
      tokenType: d.get("tokenType") === "EXPO" ? "EXPO" : "FCM",
    }));
  },
  async send(tokens, message, tokenTypes) {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return { successCount: 0, failureCount: 0, invalidIndexes: [] };
    return sendOfferBySender(tokens, tokenTypes, message, { FCM: sendFcmOffer, EXPO: sendExpoOffer });
  },
  async removeTokens(vendorUid, ids) {
    const store = db();
    const batch = store.batch();
    for (const id of ids) batch.delete(store.collection("vendors").doc(vendorUid).collection("pushTokens").doc(id));
    await batch.commit();
  },
  log(message, code) {
    console.error(`[vendor-notify] ${message}`, code ?? "");
  },
};

/** Sends a fixed-text message about one order to a store (cancelled, rider coming, delivered). Never throws. */
export async function notifyVendorMessage(vendorUid: string, orderId: string, message: OfferMessage): Promise<OfferPushResult> {
  try {
    return await notifyVendorOfferWith(liveDeps, vendorUid, orderId, message);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/** Pushes "new order" to every registered device of one store. Never throws. */
export async function notifyVendorOffer(vendorUid: string, orderId: string): Promise<OfferPushResult> {
  try {
    return await notifyVendorOfferWith(liveDeps, vendorUid, orderId);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/**
 * Pushes an offer to the stores that can take an order to this pincode right now: approved, active, online and seen in
 * the last few minutes. At most OFFER_POOL_PUSH_LIMIT stores. Never throws.
 */
export async function notifyOfferPool(store: Firestore, orderId: string, pincode: string): Promise<void> {
  try {
    if (!pincode || !orderId) return;
    const apps = await store
      .collection("vendorApplications")
      .where("servicePincodes", "array-contains", pincode)
      .limit(OFFER_POOL_PUSH_LIMIT)
      .get();
    const now = Date.now();
    const uids: string[] = [];
    for (const doc of apps.docs) {
      if (!doc.id.startsWith("VAPP-")) continue;
      const uid = doc.id.slice(5);
      const vendor = operatorOf(await loadVendor(uid));
      const fresh = vendor.lastSeenAt !== null && now - vendor.lastSeenAt <= OFFER_PUSH_FRESHNESS_MS;
      if (vendor.canOperate && vendor.isOnline && fresh) uids.push(uid);
    }
    // Only stores that have the items on their shelf: the others could not accept it.
    const orderDoc = await store.collection("orders").doc(orderId).get();
    const stocked: string[] = [];
    for (const uid of uids) {
      if (!orderDoc.exists || (await ordersWithStock(uid, [{ order: orderDoc.data() as Record<string, unknown>, item: uid }])).length === 1) stocked.push(uid);
    }
    uids.length = 0;
    uids.push(...stocked);
    await Promise.all(uids.map((uid) => notifyVendorOffer(uid, orderId)));
  } catch (err) {
    console.error("[vendor-notify] offer pool failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

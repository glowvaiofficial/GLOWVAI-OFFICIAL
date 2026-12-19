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
import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { enqueueFailedPush } from "@/lib/shop/pushOutbox";
import { splitByCapacity } from "./capacity";
import { countActiveOrders } from "./capacityStore";
import { rankStores, RANKED_PUSH_COUNT, type RankCandidate } from "./ranking";
import { readVendorRouting } from "./offerWindowStore";
import { vendorLocation } from "@/lib/shop/tracking";
import { metersBetween } from "@/lib/shop/routingRules";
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
  const r = await notifyVendorMessageRetry(vendorUid, orderId, message);
  await enqueueFailedPush(r, { kind: "vendor_message", targetId: vendorUid, orderId, message, view: null });
  return r;
}

/** The same send without queueing (used by the retry queue itself). */
export async function notifyVendorMessageRetry(vendorUid: string, orderId: string, message: OfferMessage): Promise<OfferPushResult> {
  try {
    return await notifyVendorOfferWith(liveDeps, vendorUid, orderId, message);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

/** Pushes "new order" to every registered device of one store. Never throws. */
export async function notifyVendorOffer(vendorUid: string, orderId: string): Promise<OfferPushResult> {
  const r = await notifyVendorOfferRetry(vendorUid, orderId);
  await enqueueFailedPush(r, { kind: "vendor_offer", targetId: vendorUid, orderId, message: null, view: null });
  return r;
}

/** The same send without queueing (used by the retry queue itself). */
export async function notifyVendorOfferRetry(vendorUid: string, orderId: string): Promise<OfferPushResult> {
  try {
    return await notifyVendorOfferWith(liveDeps, vendorUid, orderId);
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

type RoutingDoc = Record<string, unknown>;

async function rankAndRecord(store: Firestore, orderId: string, order: RoutingDoc, uids: string[], now: number): Promise<string[]> {
  try {
    const routing = await readVendorRouting(store, now);
    const pin = (order.customerLocation ?? null) as { lat?: number; lng?: number } | null;
    const candidates: RankCandidate[] = [];
    for (const uid of uids) {
      const rec = await loadVendor(uid);
      const at = rec.app ? vendorLocation(rec.app, rec.overlay) : null;
      const distanceKm = at && pin && Number.isFinite(pin.lat) && Number.isFinite(pin.lng) ? metersBetween(at, { lat: Number(pin.lat), lng: Number(pin.lng) }) / 1000 : null;
      const seen = operatorOf(rec).lastSeenAt;
      candidates.push({ uid, distanceKm, stockCoverage: 1, seenAgoSec: seen === null ? 1800 : Math.max(0, (now - seen) / 1000), acceptRate: null });
    }
    // Capacity (off while maxActiveOrders is 0): full stores are skipped, unless every store is full.
    const cap = splitByCapacity(uids, routing.maxActiveOrders > 0 ? await countActiveOrders(store, uids) : {}, routing.maxActiveOrders);
    const kept = new Set(cap.eligible);
    const ranked = rankStores(candidates.filter((c) => kept.has(c.uid)));
    const pushedTo = routing.rankingEnabled ? ranked.slice(0, RANKED_PUSH_COUNT).map((r) => r.uid) : ranked.map((r) => r.uid);
    const shadow: Record<string, unknown> = { orderId, at: now, enabled: routing.rankingEnabled, ranked, pushedTo };
    if (cap.skipped.length || cap.allFull) shadow.capacity = { limit: routing.maxActiveOrders, skipped: cap.skipped, allFull: cap.allFull };
    await store.collection("routingShadow").doc(orderId).set(shadow);
    return pushedTo;
  } catch {
    return uids; // ranking must never stop the push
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
    // Ranking (Phase 3): always worked out and written for review; it changes who is pushed only when the owner switches it on.
    const ordered = await rankAndRecord(store, orderId, orderDoc.exists ? (orderDoc.data() as Record<string, unknown>) : {}, uids, now);
    await Promise.all(ordered.map((uid) => notifyVendorOffer(uid, orderId)));
    if (ordered.length > 0) await logOrderEvent(orderId, "vendor_notified", "System");
  } catch (err) {
    console.error("[vendor-notify] offer pool failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

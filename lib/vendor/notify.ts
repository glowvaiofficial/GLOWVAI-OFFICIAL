// Tells vendors that a new order is waiting for them (an offer). Server only. Never throws: a failed push must never
// fail the checkout or the payment webhook that called it. Failures are logged with a short code only.
//
// HOW TO USE (shop routes):
//   await notifyOfferPool(db(), orderId, pincode);   // after an order becomes PLACED (COD, or payment confirmed)
//   await notifyVendorOffer(vendorUid, orderId);     // one store
//
// Sending needs the Admin SDK credentials (FIREBASE_SERVICE_ACCOUNT_JSON). Without them nothing is sent and nothing fails.
import "server-only";
import { after } from "next/server";
import type { Firestore } from "firebase-admin/firestore";
import { db, messaging } from "@/lib/shop/server";
import { sendExpoBatch } from "@/lib/shop/notifications/expoSend";
import { PUSH_TOKEN_MAX, notifyVendorOfferWith, sendOfferBySender, type OfferMessage, type OfferPushDeps, type OfferPushResult, type OfferSendReport } from "./push";
import { declinedBy, offerBlock, orderPincode, PRIORITY_MS } from "./orders";
import { heldUntil, offerStartOf } from "./offerWindow";
import { alertFree, mayRingAgain, orderStillRinging, poolDue, ringCheckDue, ringDue, ringEntryOf, ringNotification, POOL_GAP_MS, RING_CHANNEL, RING_FAST_REPEATS, RING_GAP_MS, type RingEntry } from "./offerRing";
import { ordersWithStock } from "./offerStock";
import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { askToKeepOffering } from "@/lib/shop/keepOffering";
import { cancelIfNobodyHasIt } from "@/lib/shop/noStock";
import { raise } from "@/lib/shop/watch";
import { MISSED_NOTICES, MISSED_RINGS, noAnswerText, noStoreText } from "@/lib/shop/watchRules";
import { drainPushOutbox, enqueueFailedPush } from "@/lib/shop/pushOutbox";
import { splitByCapacity } from "./capacity";
import { countActiveOrders } from "./capacityStore";
import { rankStores, RANKED_PUSH_COUNT, type RankCandidate } from "./ranking";
import { readVendorRouting } from "./offerWindowStore";
import { vendorLocation } from "@/lib/shop/tracking";
import { metersBetween } from "@/lib/shop/routingRules";
import { promiseTimeOf } from "@/lib/promise/rules";
import { loadVendor, operatorOf, storeUidsFor } from "./store";
import type { OperatingVendor } from "./state";

/** Most stores one order is offered to by push at once (the offer pool is capped the same way on the app side). */
export const OFFER_POOL_PUSH_LIMIT = 10;
/** Stores looked at for one order, so stores that are switched off do not use up the places of open ones. */
const OFFER_POOL_READ_LIMIT = 20;

/** The Android channel a new-order push is sent to: 'new-orders' (max importance, strong vibration) is created by the vendor app on start; older builds fall back. */
export const VENDOR_PUSH_CHANNEL = "new-orders";

const INVALID_TOKEN_CODES = new Set(["messaging/invalid-registration-token", "messaging/registration-token-not-registered"]);

// FCM tokens (the vendor web and Android app). Notification plus data, so the vendor app shows it.
async function sendFcm(tokens: string[], message: OfferMessage, android: { channelId: string; sound: string; tag?: string }): Promise<OfferSendReport> {
  const res = await messaging().sendEachForMulticast({
    tokens,
    notification: { title: message.title, body: message.body },
    data: message.data,
    // High priority and a high-importance channel, so a new order pops up on the screen even when the app is closed.
    // (Without a channel Android files it under the quiet default one and nothing shows.)
    android: { priority: "high", notification: android },
  });
  const invalidIndexes: number[] = [];
  res.responses.forEach((r, i) => {
    if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) invalidIndexes.push(i);
  });
  return { successCount: res.successCount, failureCount: res.failureCount, invalidIndexes };
}

const sendFcmOffer = (tokens: string[], message: OfferMessage) => sendFcm(tokens, message, { channelId: message.data.channelId || VENDOR_PUSH_CHANNEL, sound: "default" });

// The loud ring, only for devices that said they have its channel.
const sendRingOffer = (tokens: string[], message: OfferMessage) => sendFcm(tokens, message, ringNotification(message.data.orderId));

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
      ringChannel: String(d.get("ringChannel") ?? ""),
    }));
  },
  async send(tokens, message, tokenTypes, ring) {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) return { successCount: 0, failureCount: 0, invalidIndexes: [] };
    return sendOfferBySender(tokens, tokenTypes, message, { FCM: sendFcmOffer, EXPO: sendExpoOffer, RING: sendRingOffer }, ring);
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
  const r = await sendOffer(vendorUid, orderId, true);
  await enqueueFailedPush(r, { kind: "vendor_offer", targetId: vendorUid, orderId, message: null, view: null });
  return r;
}

/** The same send without queueing (used by the retry queue itself). A retry can come minutes later, so it rings loudly only
 *  while the order still waits for a store; otherwise it stays the ordinary notification. A store that can no longer take
 *  the order (taken, declined, or sent to another store by staff meanwhile) is told nothing. */
export async function notifyVendorOfferRetry(vendorUid: string, orderId: string): Promise<OfferPushResult> {
  let waiting = false;
  try {
    const order = (await db().collection("orders").doc(orderId).get()).data() as RoutingDoc | undefined;
    if (order && offerBlock(order, operatorOf(await loadVendor(vendorUid, { fresh: true })), Date.now()) !== null) return { sent: 0, failed: 0, removed: 0 };
    waiting = orderStillRinging(order, Date.now());
  } catch {
    // not known: the ordinary notification
  }
  return sendOffer(vendorUid, orderId, waiting);
}

/**
 * Takes the store's alert for this order. False when its phones were alerted for another order in the last seconds (alertFree).
 * Only for stores with a phone that rings: the ordinary alert is never repeated, so an older app must get every one.
 * When this cannot be decided the store is alerted: twice is better than never.
 */
async function claimAlert(vendorUid: string, orderId: string): Promise<boolean> {
  try {
    const store = db();
    const slot = store.collection("vendorRingSlots").doc(vendorUid);
    const free = await store.runTransaction(async (tx) => {
      const now = Date.now();
      if (!alertFree((await tx.get(slot)).data(), orderId, now)) return false;
      tx.set(slot, { orderId, at: now });
      return true;
    });
    return free || !(await liveDeps.loadTokens(vendorUid)).some((t) => t.tokenType !== "EXPO" && t.ringChannel === RING_CHANNEL);
  } catch {
    return true;
  }
}

async function sendOffer(vendorUid: string, orderId: string, ring: boolean): Promise<OfferPushResult> {
  try {
    if (ring && !(await claimAlert(vendorUid, orderId))) {
      // The store was alerted a moment ago for another order. This one counts as rung, so its repeats go on as usual.
      await recordRing(vendorUid, orderId);
      return { sent: 1, failed: 0, removed: 0, rung: 1 };
    }
    const r = await notifyVendorOfferWith(liveDeps, vendorUid, orderId, undefined, { noRing: !ring });
    if (r.rung) await recordRing(vendorUid, orderId);
    return r;
  } catch {
    return { sent: 0, failed: 0, removed: 0 };
  }
}

// vendorOfferRings/{orderId}: when each store was last rung for the order, and how many repeats it has had.
const ringRef = (store: Firestore, orderId: string) => store.collection("vendorOfferRings").doc(orderId);

// A lost record only means no repeats for this store. Never throws.
async function recordRing(vendorUid: string, orderId: string): Promise<void> {
  try {
    await ringRef(db(), orderId).set({ orderId, stores: { [vendorUid]: { lastAt: Date.now() } } }, { merge: true });
  } catch (err) {
    console.error("[vendor-notify] ring record failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

/** Most waiting orders looked at for a repeat in one pass. */
const RING_ORDERS_PER_PASS = 20;

/** The orders of this pass. With more waiting than fit, every minute takes the next ones, so none is left out. */
export function passOf<T>(rows: T[], now: number, size = RING_ORDERS_PER_PASS): T[] {
  if (rows.length <= size) return rows;
  const start = (Math.floor(now / 60_000) * size) % rows.length;
  return [...rows.slice(start), ...rows.slice(0, start)].slice(0, size);
}

// A store that said no to this order did answer: that is watched where it declines (lib/shop/watch.ts noteDecline).
const tellNoAnswer = async (store: Firestore, orderId: string, order: RoutingDoc, vendor: OperatingVendor, times: number): Promise<void> =>
  declinedBy(order).includes(vendor.uid) ? undefined : raise(store, {
    kind: "STORE_NO_ANSWER", side: "STORE", orderId, partyId: vendor.uid, partyName: vendor.storeName,
    detail: noAnswerText({ times, since: offerStartOf(order), seenAt: vendor.lastSeenAt, now: Date.now() }),
  });

/** Offers the order to these stores and counts it (vendorOfferRings asked.{uid}), so a store that never answers is noticed. */
async function askStores(store: Firestore, orderId: string, order: RoutingDoc, uids: string[], asked: RoutingDoc): Promise<void> {
  if (uids.length === 0) return;
  await ringRef(store, orderId).set({ orderId, asked: Object.fromEntries(uids.map((uid) => [uid, (Number(asked[uid]) || 0) + 1])) }, { merge: true }).catch(() => undefined);
  await Promise.all(
    uids.map(async (uid) => {
      const r = await notifyVendorOffer(uid, orderId);
      const missed = Number(asked[uid]) || 0;
      if (r.sent > 0 && missed < MISSED_NOTICES) return;
      const vendor = operatorOf(await loadVendor(uid));
      if (r.sent > 0) return tellNoAnswer(store, orderId, order, vendor, missed);
      await raise(store, {
        kind: "STORE_UNREACHABLE", side: "STORE", orderId, partyId: uid, partyName: vendor.storeName,
        detail: "It is switched on, but no phone took the new-order alert. It must open the vendor app and allow notifications. Call the store.",
      });
    }),
  );
}

/** The customer was told that the store is back later today: an order that waits for that is no alarm for the owner. */
const waitsForBreak = (order: RoutingDoc): boolean => promiseTimeOf(order.promise)?.mode === "LATER_TODAY" && Number(promiseTimeOf(order.promise)?.etaAt) > Date.now();

const tellNoStore = (store: Firestore, orderId: string, pincode: string, why: Record<string, number>): Promise<void> =>
  raise(store, { kind: "NO_STORE_FREE", side: "ORDER", orderId, partyId: pincode, partyName: "", detail: noStoreText(why) });

async function ringStoreAgain(store: Firestore, orderId: string, order: RoutingDoc, uid: string, known: RingEntry | null): Promise<boolean> {
  try {
    const vendor = operatorOf(await loadVendor(uid, { fresh: true }));
    // A store that declined or went offline is dropped here, before the stock and transaction reads.
    if (!mayRingAgain({ order, overlay: undefined, vendor, entry: known, now: Date.now() })) return false;
    if ((await ordersWithStock(uid, [{ order, item: uid }])).length === 0) return false;
    // Claimed before sending: of two passes at the same moment only one sees the ring as due.
    const claimed = await store.runTransaction(async (tx) => {
      const [orderSnap, overlaySnap, ringSnap] = await tx.getAll(store.collection("orders").doc(orderId), store.collection("admin_orders").doc(orderId), ringRef(store, orderId));
      const now = Date.now();
      const entry = ringEntryOf(ringSnap.data(), uid);
      if (!entry || !mayRingAgain({ order: orderSnap.data(), overlay: overlaySnap.data(), vendor, entry, now })) return false;
      tx.set(ringRef(store, orderId), { stores: { [uid]: { lastAt: now, repeats: entry.repeats + 1 } } }, { merge: true });
      return true;
    });
    if (!claimed) return false;
    if (await claimAlert(uid, orderId)) await notifyVendorOfferWith(liveDeps, uid, orderId, undefined, { ringOnly: true });
    // Every earlier ring went unanswered: the first one and the repeats before this one.
    const missed = known ? known.repeats + 1 : 0;
    if (missed >= MISSED_RINGS) await tellNoAnswer(store, orderId, order, vendor, missed);
    return true;
  } catch (err) {
    console.error("[vendor-notify] repeat ring failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return false;
  }
}

/**
 * Rings again, at the stores that were already rung, for orders still waiting for a store. `placed` is the caller's list of
 * PLACED orders, used only to pick candidates: every condition is checked again on fresh data. Never throws.
 */
export async function repeatOfferRings(store: Firestore, placed: { id: string; order: RoutingDoc }[]): Promise<number> {
  try {
    const now = Date.now();
    const waiting = passOf(placed.filter((p) => orderStillRinging(p.order, now) && now - offerStartOf(p.order) >= RING_GAP_MS), now);
    if (waiting.length === 0) return 0;
    const snaps = await store.getAll(...waiting.map((p) => ringRef(store, p.id)));
    let rung = 0;
    await Promise.all(
      waiting.map(async (p, i) => {
        const rings = snaps[i].data();
        // Stores that could not be asked before (switched off, no stock) get their first ring here.
        if (poolDue(p.order, rings?.poolAt, now)) rung += await askNewStores(store, p.id, p.order, rings, now);
        // One store after another: they all claim on the same ring document, so side by side they would only block each other.
        for (const uid of Object.keys((rings?.stores ?? {}) as RoutingDoc)) {
          const entry = ringEntryOf(rings, uid);
          if (ringDue(entry, now) && (await ringStoreAgain(store, p.id, p.order, uid, entry))) rung += 1;
        }
      }),
    );
    return rung;
  } catch (err) {
    console.error("[vendor-notify] repeat rings failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return 0;
  }
}

const ringChecks = new Map<string, number>();

/**
 * The same repeat for one order, called while its customer watches the tracking screen. The store poll cannot be relied on
 * for this: it stops when every store has closed the app, which is when the repeat matters. Never throws.
 */
export async function ringWaitingOrder(store: Firestore, orderId: string): Promise<number> {
  if (!ringCheckDue(ringChecks, orderId, Date.now())) return 0;
  try {
    const snap = await store.collection("orders").doc(orderId).get();
    return snap.exists ? await repeatOfferRings(store, [{ id: orderId, order: snap.data() as RoutingDoc }]) : 0;
  } catch (err) {
    console.error("[vendor-notify] waiting order ring failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return 0;
  }
}

/**
 * After the response is sent: rings a waiting order again until a store answers, then hands it to a second function
 * (lib/shop/keepOffering.ts), so the first ten minutes do not depend on anyone having an app open. After that the 15-minute
 * schedule and every open app carry on. Ends as soon as the order is taken or cancelled. The routes that place orders allow
 * for this with maxDuration = 300. Outside a request (tests, scripts) there is no after(), and nothing is scheduled.
 */
function keepRinging(store: Firestore, orderId: string): void {
  try {
    after(async () => {
      for (let i = 0; i < RING_FAST_REPEATS; i++) {
        await new Promise((resolve) => setTimeout(resolve, RING_GAP_MS + 1_000));
        // One failed read must not end the rings.
        try {
          const order = (await store.collection("orders").doc(orderId).get()).data() as RoutingDoc | undefined;
          if (!orderStillRinging(order, Date.now())) return;
          await repeatOfferRings(store, [{ id: orderId, order }]);
          await drainPushOutbox();
        } catch (err) {
          console.error("[vendor-notify] ring round failed", (err as { code?: string })?.code ?? "UNKNOWN");
        }
      }
      await askToKeepOffering(orderId, Date.now());
    });
  } catch {
    // not inside a request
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
      // seenAgoSec 0 for every store: a store that is switched on is open, however long ago its app was seen.
      candidates.push({ uid, distanceKm, stockCoverage: 1, seenAgoSec: 0, acceptRate: null });
    }
    // Capacity (off while maxActiveOrders is 0): full stores are skipped, unless every store is full.
    const cap = splitByCapacity(uids, routing.maxActiveOrders > 0 ? await countActiveOrders(store, uids) : {}, routing.maxActiveOrders);
    const kept = new Set(cap.eligible);
    const ranked = rankStores(candidates.filter((c) => kept.has(c.uid)));
    const pushedTo = ranked.slice(0, routing.rankingEnabled ? RANKED_PUSH_COUNT : OFFER_POOL_PUSH_LIMIT).map((r) => r.uid);
    const shadow: Record<string, unknown> = { orderId, at: now, enabled: routing.rankingEnabled, ranked, pushedTo };
    if (cap.skipped.length || cap.allFull) shadow.capacity = { limit: routing.maxActiveOrders, skipped: cap.skipped, allFull: cap.allFull };
    await store.collection("routingShadow").doc(orderId).set(shadow);
    return pushedTo;
  } catch {
    return uids.slice(0, OFFER_POOL_PUSH_LIMIT); // ranking must never stop the push
  }
}

/** The stores that can take this order right now: approved, active, switched on, serving the pincode and holding the items.
 *  `why` counts what keeps the others from it. */
async function storesFor(store: Firestore, order: RoutingDoc, pincode: string): Promise<{ uids: string[]; why: Record<string, number> }> {
  const nearby = await storeUidsFor(store, pincode, OFFER_POOL_READ_LIMIT);
  const now = Date.now();
  const why: Record<string, number> = {};
  const not = (reason: string): null => {
    why[reason] = (why[reason] ?? 0) + 1;
    return null;
  };
  const checked = await Promise.all(
    nearby.map(async (uid) => {
      try {
        // Read fresh: the switch may have changed a moment ago on another server instance.
        const block = offerBlock(order, operatorOf(await loadVendor(uid, { fresh: true })), now);
        if (block !== null) return not(block);
        // Only stores that have the items on their shelf: the others could not accept it.
        return (await ordersWithStock(uid, [{ order, item: uid }])).length === 1 ? uid : not("NO_STOCK");
      } catch (err) {
        console.error("[vendor-notify] store check failed", (err as { code?: string })?.code ?? "UNKNOWN");
        return not("UNKNOWN");
      }
    }),
  );
  return { uids: checked.filter((uid): uid is string => uid !== null), why };
}

/** Offers a waiting order to the stores that were not rung for it yet. One pass at a time claims the look-up. Never throws. */
async function askNewStores(store: Firestore, orderId: string, order: RoutingDoc, rings: RoutingDoc | undefined, now: number): Promise<number> {
  try {
    const pincode = orderPincode(order);
    if (!pincode) return 0;
    const claimed = await store.runTransaction(async (tx) => {
      if (!poolDue(order, (await tx.get(ringRef(store, orderId))).data()?.poolAt, now)) return false;
      tx.set(ringRef(store, orderId), { orderId, poolAt: now }, { merge: true });
      return true;
    });
    if (!claimed) return 0;
    const { uids, why } = await storesFor(store, order, pincode);
    if (uids.length === 0) {
      if (!(await cancelIfNobodyHasIt(store, orderId)) && !waitsForBreak(order)) await tellNoStore(store, orderId, pincode, why);
      return 0;
    }
    const already = Object.keys((rings?.stores ?? {}) as RoutingDoc);
    const fresh = uids.filter((uid) => !already.includes(uid)).slice(0, OFFER_POOL_PUSH_LIMIT);
    await askStores(store, orderId, order, fresh, (rings?.asked ?? {}) as RoutingDoc);
    return fresh.length;
  } catch (err) {
    console.error("[vendor-notify] new stores not asked", (err as { code?: string })?.code ?? "UNKNOWN");
    return 0;
  }
}

/**
 * The stores with the paid priority plan among `uids`, when the order is theirs alone for PRIORITY_MS; null when there are none
 * (or nobody else to hold it back from). The look-up of the other stores is made due right after that minute, so the next pass
 * (keepRinging, the customer's tracking screen or any open app) rings them. Never throws: without it everyone is asked at once.
 */
async function priorityFirst(store: Firestore, orderId: string, order: RoutingDoc, uids: string[], now: number): Promise<string[] | null> {
  try {
    // One head start per order.
    if (((order.dispatch ?? {}) as RoutingDoc).firstUntil) return null;
    const rows = await Promise.all(uids.map(async (uid) => ((operatorOf(await loadVendor(uid)).priorityUntil ?? 0) > now ? uid : null)));
    const first = rows.filter((uid): uid is string => uid !== null).slice(0, OFFER_POOL_PUSH_LIMIT);
    if (first.length === 0 || first.length === uids.length) return null;
    await store.collection("orders").doc(orderId).update({ "dispatch.firstFor": first, "dispatch.firstUntil": now + PRIORITY_MS, updatedAt: now });
    await ringRef(store, orderId).set({ orderId, poolAt: now - POOL_GAP_MS + PRIORITY_MS }, { merge: true });
    return first;
  } catch (err) {
    console.error("[vendor-notify] priority failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return null;
  }
}

/**
 * Pushes an offer to the stores that can take this order right now (storesFor), at most OFFER_POOL_PUSH_LIMIT. Then keeps
 * asking in the background until one accepts or the order is cancelled. At night only the stores that are open are asked, once;
 * releaseNightOrders (lib/shop/nightOrders.ts) rings the others when they open. Never throws.
 */
export async function notifyOfferPool(store: Firestore, orderId: string, pincode: string): Promise<void> {
  if (!pincode || !orderId) return;
  let night = false;
  try {
    const order = (await store.collection("orders").doc(orderId).get()).data() as RoutingDoc | undefined;
    if (!order) return;
    const now = Date.now();
    night = heldUntil(order, now) !== null;
    // A lost note only means the stores are looked up again sooner.
    const noted = ringRef(store, orderId).set({ orderId, poolAt: now }, { merge: true }).catch(() => undefined);
    const [{ uids, why }] = await Promise.all([storesFor(store, order, pincode), noted]);
    // Ranking (Phase 3): always worked out and written for review. While it is off it only decides who is left out when more
    // than OFFER_POOL_PUSH_LIMIT stores can take the order.
    const ranked = await rankAndRecord(store, orderId, order, uids, now);
    const first = await priorityFirst(store, orderId, order, uids, now);
    const ordered = first ?? ranked;
    // At night nobody needs to be open: the owner is not told.
    if (ordered.length === 0 && !night && !waitsForBreak(order)) await tellNoStore(store, orderId, pincode, why);
    await askStores(store, orderId, order, ordered, {});
    if (ordered.length > 0) await logOrderEvent(orderId, "vendor_notified", "System");
  } catch (err) {
    console.error("[vendor-notify] offer pool failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
  // Also when no store was rung or a read failed: one may come online in a minute.
  if (!night) keepRinging(store, orderId);
}

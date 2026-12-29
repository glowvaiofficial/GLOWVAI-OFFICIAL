// Server side of offers: finds promo codes and automatic offers, and counts how often each has been used. Used by the
// cart quote and the order, through lib/shop/offerResolve.ts.
import "server-only";
import { createHash } from "node:crypto";
import type { AggregateField, AggregateQuery, DocumentReference, DocumentSnapshot, Firestore, Query, QuerySnapshot, Transaction } from "firebase-admin/firestore";
import { phoneKey, readOffer, type Offer, type OfferUsage } from "./offers";
import { isUnpaidPending } from "./pendingPayment";

const CANCELLED = new Set(["CANCELLED", "VENDOR_REJECTED"]);

/** An order that gives its coupon back: cancelled, refused by the store, or fully refunded. */
export function gaveBack(d: Record<string, unknown> | undefined): boolean {
  return !d || CANCELLED.has(String(d.status ?? "")) || (d.payment as { status?: unknown } | undefined)?.status === "REFUNDED";
}

// The enabled offer with this code, or null. Only a valid stored offer is returned.
export async function findOfferByCode(store: Firestore, code: string): Promise<Offer | null> {
  const snap = await store.collection("offers").where("code", "==", code).limit(5).get();
  for (const doc of snap.docs) {
    const offer = readOffer(doc.id, doc.data());
    if (offer && !offer.automatic && offer.code === code) return offer;
  }
  return null;
}

/** Every offer with a code, for the coupon list. Kept 30 seconds: the list is the same for everyone, the checks are not. */
let codeOffers: { at: number; value: Offer[] } | null = null;
export async function listCodeOffers(store: Firestore, now = Date.now()): Promise<Offer[]> {
  if (codeOffers && now - codeOffers.at < 30_000) return codeOffers.value;
  const snap = await store.collection("offers").where("automatic", "==", false).limit(100).get();
  const value = snap.docs.map((doc) => readOffer(doc.id, doc.data())).filter((o): o is Offer => o !== null && !o.automatic);
  codeOffers = { at: now, value };
  return value;
}

// The automatic offers that are switched on. Each is checked again by the rules before it is applied.
export async function findAutomaticOffers(store: Firestore): Promise<Offer[]> {
  const snap = await store.collection("offers").where("automatic", "==", true).limit(50).get();
  const out: Offer[] = [];
  for (const doc of snap.docs) {
    const offer = readOffer(doc.id, doc.data());
    if (offer && offer.automatic) out.push(offer);
  }
  return out;
}

// One place counts coupon use, for the first check (cart quote, order) and again inside the order transaction.
//  - The first check leaves out the customer's own unpaid online order: placing a new order reuses or closes it, so a
//    retry after a failed payment is not told "already used".
//  - Inside the transaction everything not cancelled counts.
// Counts come from the orders themselves, so a cancelled or expired order frees its use without any extra bookkeeping.
type CountQuery = AggregateQuery<{ count: AggregateField<number> }>;
interface Reader {
  docs(q: Query): Promise<QuerySnapshot>;
  count(q: CountQuery): Promise<number>;
}
const plainReader: Reader = { docs: (q) => q.get(), count: async (q) => (await q.get()).data().count };
const txReader = (tx: Transaction): Reader => ({ docs: (q) => tx.get(q), count: async (q) => (await tx.get(q)).data().count });

const OWN_ORDERS_MAX = 200;

async function ownUse(read: Reader, orders: Query, uid: string): Promise<{ used: number; unpaid: number }> {
  const snap = await read.docs(orders.where("userId", "==", uid).limit(OWN_ORDERS_MAX));
  let used = 0;
  let unpaid = 0;
  for (const doc of snap.docs) {
    const d = doc.data();
    if (gaveBack(d)) continue;
    if (isUnpaidPending(d)) unpaid += 1;
    else used += 1;
  }
  return { used, unpaid };
}

const ordersWith = (store: Firestore, offer: Offer): Query =>
  offer.automatic ? store.collection("orders").where("offerId", "==", offer.id) : store.collection("orders").where("couponCode", "==", offer.code);

// All orders that still hold their use. Count queries, not a read of every order, so it stays cheap and has no ceiling.
async function totalUse(read: Reader, orders: Query): Promise<number> {
  const refunded = orders.where("payment.status", "==", "REFUNDED");
  const ended = (q: Query) => q.where("status", "in", [...CANCELLED]);
  // A cancelled order that was also refunded is in both counts, so it is added back once.
  const [all, cancelled, paidBack, both] = await Promise.all([read.count(orders.count()), read.count(ended(orders).count()), read.count(refunded.count()), read.count(ended(refunded).count())]);
  return all - cancelled - paidBack + both;
}

const LOCKS = "offerLocks";
const lockId = (...parts: string[]) => createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 40);

// First-order offers: one per phone number and one per device, whatever account is used. Each keeps a document named by a
// hash (no phone number or device id is stored) that points at the order that used it. The order decides whether the use
// still counts, so a cancelled or refunded order frees it with no extra bookkeeping.
export const COUPON_CLAIMS = "couponClaims";
export interface FirstOrderKeys {
  phone?: string | null;
  deviceId?: string | null;
}
const claimRefs = (store: Firestore, who: FirstOrderKeys) => {
  const phone = phoneKey(who.phone);
  const ids = [phone ? lockId("first-order", "phone", phone) : null, who.deviceId ? lockId("first-order", "device", who.deviceId) : null];
  return ids.filter((x): x is string => x !== null).map((id) => store.collection(COUPON_CLAIMS).doc(id));
};

type Get = (ref: DocumentReference) => Promise<DocumentSnapshot>;
async function claimed(get: Get, store: Firestore, uid: string, refs: DocumentReference[], ownUnpaidCounts: boolean): Promise<boolean> {
  for (const ref of refs) {
    const orderId = (await get(ref)).data()?.orderId;
    if (typeof orderId !== "string" || !orderId) continue;
    const order = (await get(store.collection("orders").doc(orderId))).data();
    if (gaveBack(order)) continue;
    if (!ownUnpaidCounts && order && order.userId === uid && isUnpaidPending(order)) continue;
    return true;
  }
  return false;
}

/** True when a first-order offer is no longer open to this customer: an order already, or the phone or device used one. */
async function firstOrderUsed(store: Firestore, uid: string, who: FirstOrderKeys): Promise<boolean> {
  if ((await ownUse(plainReader, store.collection("orders"), uid)).used > 0) return true;
  return claimed((ref) => ref.get(), store, uid, claimRefs(store, who), false);
}

// How often an offer has been used: all orders (only read when the offer has a total limit) and this customer's orders.
export async function offerUsage(store: Firestore, offer: Offer, uid: string | null, who: FirstOrderKeys = {}): Promise<OfferUsage> {
  const orders = ordersWith(store, offer);
  const [total, own, notFirstOrder] = await Promise.all([
    offer.totalLimit === null ? 0 : totalUse(plainReader, orders),
    uid ? ownUse(plainReader, orders, uid) : { used: 0, unpaid: 0 },
    offer.firstOrderOnly && uid ? firstOrderUsed(store, uid, who) : false,
  ]);
  return { total: Math.max(0, total - own.unpaid), forCustomer: own.used, notFirstOrder };
}


export interface OfferClaim {
  uid: string;
  orderId: string;
  now: number;
  /** The admin offer on this order, or null for a built-in code or no discount. */
  offer: Offer | null;
  /** A built-in code allowed once per customer (FIRST), or null. */
  onceCode: string | null;
  /** The customer's phone number and device, for a first-order offer. */
  who?: FirstOrderKeys;
}

/**
 * Checks the limits again inside the order transaction. Every order that uses a limited offer reads and writes the same
 * lock document, so Firestore lets only one of two simultaneous checkouts commit first and the other counts again.
 * Reads only: call before any write, then `commit` with the order's own writes. Returns the message when it is refused.
 */
export async function claimOfferTx(tx: Transaction, store: Firestore, c: OfferClaim): Promise<{ ok: true; commit: () => void } | { ok: false; error: string }> {
  if (!c.offer && !c.onceCode) return { ok: true, commit: () => undefined };
  const read = txReader(tx);
  const key = c.offer ? c.offer.id : `code:${c.onceCode}`;
  const locks = [store.collection(LOCKS).doc(lockId(key, c.uid))];
  if (c.offer && c.offer.totalLimit !== null) locks.push(store.collection(LOCKS).doc(lockId(key)));
  for (const ref of locks) await tx.get(ref);
  const orders = c.offer ? ordersWith(store, c.offer) : store.collection("orders").where("couponCode", "==", c.onceCode);
  const own = await ownUse(read, orders, c.uid);
  if (own.used + own.unpaid >= (c.offer?.perCustomerLimit ?? 1)) return { ok: false, error: "You have already used this offer. Remove it and try again." };
  if (c.offer && c.offer.totalLimit !== null && (await totalUse(read, orders)) >= c.offer.totalLimit) {
    return { ok: false, error: "This offer was just fully used. Check your bag total and try again." };
  }
  const firstOnly = c.offer?.firstOrderOnly === true;
  const claims = firstOnly ? claimRefs(store, c.who ?? {}) : [];
  if (firstOnly) {
    const mine = await ownUse(read, store.collection("orders"), c.uid);
    if (mine.used + mine.unpaid > 0 || (await claimed((ref) => tx.get(ref), store, c.uid, claims, true))) {
      return { ok: false, error: "This code is for your first order only. Remove it and try again." };
    }
  }
  return {
    ok: true,
    commit: () => {
      locks.forEach((ref) => tx.set(ref, { offer: key, orderId: c.orderId, updatedAt: c.now }));
      claims.forEach((ref) => tx.set(ref, { orderId: c.orderId, updatedAt: c.now }));
    },
  };
}

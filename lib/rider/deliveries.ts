// What a partner does to an assigned order, and what the customer may read about it. Every status change, exception
// and cash record is written in the same transaction as an audit entry in riderAudit. The delivery code and the PIN
// are never written to a log or an audit entry.
import "server-only";
import { randomInt } from "node:crypto";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { firestoreRepo } from "@/lib/shop/growth/firestoreRepo";
import { notifyOrderEventDeferred } from "@/lib/shop/orderEvents";
import { notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { LIVE_TRIPS, liveTripDoc } from "./liveTrip";
import { readReason, RIDER_LATE_REASONS, tripLateMinutes } from "@/lib/shop/askedReasons";
import { runAfter, timed } from "@/lib/shop/timing";
import { recordDeliveredOrderLines } from "@/lib/pricing/lineSettlementStore";
import { recordPartnerEvent } from "./dispatch/statsStore";
import { grantOnDelivered } from "@/lib/shop/growth/referrals";
import { RiderError, NOT_FOUND_MESSAGE } from "./errors";
import type { RiderPartner } from "./auth";
import { afterWrongCode, codeLockRemaining, CODE_MAX_WRONG, CODE_LOCK_MS, type CodeState } from "./lockout";
import { hashSecret, verifySecret } from "./pin";
import { openCode, sealCode } from "./codeVault";
import {
  cashVerdict,
  cleanNote,
  codeOpen,
  customerLocation,
  deliveryDetailsView,
  DELIVERED,
  EXCEPTION_REASONS,
  LOCATION_TTL_MS,
  etaMinutes,
  isAssignedTo,
  type ExceptionReason,
  locationDoc,
  OUT,
  planDeliveryAction,
  planException,
  planStart,
  cashPending,
  cashTotal,
  splitOf,
  splitVerdict,
  paymentView,
  cleanRates,
  weekKey,
  coordsOf,
  haversineKm,
  type Doc,
  type Rejection,
} from "./rules";
import { ORDER_ID_RE } from "./assignments";

const CODE_LIFETIME_WRONG = 15;
const CODE_LIFETIME_LOCK_MS = 12 * 60 * 60_000;
import { cleanPayout, resolveEarning, storedConfigured, storedEarning } from "./payout";
import { closeAndSettle } from "./codQrStore";
import { cashQrGuard } from "./codQr";
import { PICKUP_MAX_ATTEMPTS, checkPickupCode, codeIssuedForThisStore, codeMatches } from "@/lib/vendor/pickup";

const orders = () => db().collection("orders");
const overlays = () => db().collection("admin_orders");
const locations = () => db().collection("riderLocations");
const codes = () => db().collection("riderDeliveryCodes");
const collections = () => db().collection("riderCollections");
const audit = () => db().collection("riderAudit");

const str = (v: unknown) => (typeof v === "string" ? v : "");

function reject(v: Rejection): never {
  throw new RiderError(v.code, v.status, v.message);
}

function notFound(): never {
  throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
}

export function checkOrderId(orderId: unknown): string {
  if (typeof orderId !== "string" || !ORDER_ID_RE.test(orderId)) notFound();
  return orderId;
}

async function readOrder(tx: Transaction, orderId: string) {
  const ref = orders().doc(orderId);
  const [snap, overlay] = await tx.getAll(ref, overlays().doc(orderId));
  return {
    ref,
    order: snap.exists ? (snap.data() as Doc) : null,
    overlay: overlay.exists ? (overlay.data() as Doc) : null,
  };
}

const event = (now: number, text: string) => ({ at: now, actor: "Delivery partner", event: text });
const eventsOf = (order: Doc) => (Array.isArray(order.events) ? order.events : []);

function auditEntry(tx: Transaction, entry: { orderId: string; partnerId: string; action: string; from: string; to: string; now: number; extra?: Doc }) {
  tx.set(audit().doc(), { at: entry.now, actor: "rider", orderId: entry.orderId, partnerId: entry.partnerId, action: entry.action, from: entry.from, to: entry.to, ...(entry.extra ?? {}) });
}

/**
 * Start delivery: READY_FOR_PICKUP or PACKED to OUT_FOR_DELIVERY, for the assigned partner only. The first start also
 * creates the customer's delivery code. Starting an order that is already out returns its details without a change.
 * The details (full address, first name, phone when present) are returned here and nowhere earlier.
 */
export type StartOutcome = { order: ReturnType<typeof deliveryDetailsView>; wrong?: undefined } | { wrong: true; attemptsLeft: number; lockedMs: number; order?: undefined };

export async function startDelivery(partner: RiderPartner, orderId: string, now = Date.now(), pickupCode?: string): Promise<StartOutcome> {
  const store = db();
  const result = await timed("rider start: transaction", () => store.runTransaction(async (tx): Promise<StartOutcome> => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const verdict = planStart(order, overlay, partner.id);
    if (!verdict.ok) reject(verdict);
    const needsCode = !(order.deliveryCode && typeof (order.deliveryCode as Doc).hash === "string");
    if (!verdict.transition && !needsCode) return { order: deliveryDetailsView(order) };

    // Leaving the store needs the 6-digit PICKUP CODE the store shows (issued by the vendor portal when the order is marked
    // ready; checked with the vendor helper). Eight wrong codes lock it; staff or the store can reissue.
    if (verdict.transition && pickupCode !== undefined) {
      const pk = (order.pickup ?? {}) as Doc;
      if (!codeIssuedForThisStore(order)) throw new RiderError("PICKUP_CODE_PENDING", 409, "The store has not shown a pickup code yet. Ask the store to open this order and read you the code.");
      const check = checkPickupCode(order, orderId, pickupCode);
      if (check.kind === "refuse") {
        if (check.code === "ORDER_CANCELLED") throw new RiderError("ORDER_CANCELLED", 409, "This order was cancelled.");
        throw new RiderError("NOT_READY", 409, "The store has not marked this order ready for pickup yet.");
      }
      if (check.kind === "locked") throw new RiderError("CODE_LOCKED", 423, "Too many wrong pickup codes. Ask the store or the GlowVai team to issue a new code.");
      const ok = check.kind === "ok" || (check.kind === "already" && codeMatches(order, orderId, pickupCode));
      if (!ok) {
        const attempts = (Number(pk.attempts) || 0) + 1;
        tx.update(ref, { "pickup.attempts": attempts });
        auditEntry(tx, { orderId, partnerId: partner.id, action: "PICKUP_CODE_WRONG", from: str(order.status), to: str(order.status), now, extra: { locked: attempts >= PICKUP_MAX_ATTEMPTS } });
        return { wrong: true, attemptsLeft: Math.max(0, PICKUP_MAX_ATTEMPTS - attempts), lockedMs: attempts >= PICKUP_MAX_ATTEMPTS ? 1 : 0 };
      }
    }

    const from = str(order.status);
    const patch: Doc = { updatedAt: now, events: [...eventsOf(order)] };
    if (needsCode) {
      const code = String(randomInt(0, 10000)).padStart(4, "0");
      const hash = await timed("rider start: hash", () => hashSecret(code));
      const sealed = await timed("rider start: seal", () => sealCode(code, orderId));
      tx.set(codes().doc(orderId), { ...sealed, createdAt: now });
      patch.deliveryCode = { hash, createdAt: now, wrong: 0, lockedUntil: 0 };
    }
    if (verdict.transition) {
      patch.status = OUT;
      patch.outForDeliveryAt = now;
      if (pickupCode !== undefined) {
        patch.pickedUpAt = now;
        if (!(order.pickup as Doc | undefined)?.verifiedAt) patch["pickup.verifiedAt"] = now;
        patch["pickup.verifiedBy"] = "rider";
        patch["pickup.attempts"] = 0;
      }
      if (!order.riderAcceptedAt) patch.riderAcceptedAt = now;
      (patch.events as unknown[]).push(event(now, "Picked up by the delivery partner, out for delivery"));
      auditEntry(tx, { orderId, partnerId: partner.id, action: "STATUS_CHANGED", from, to: OUT, now });
    }
    tx.update(ref, patch);
    return { order: deliveryDetailsView({ ...order, ...patch }) };
  }));
  // Out for delivery, once per order (a repeat start sends nothing). Never throws.
  if (!result.wrong) await notifyOrderEventDeferred(orderId, "out_for_delivery");
  return result;
}

/**
 * The partner is at the drop point. Only for an order assigned to them that is out for delivery. Sets
 * `riderArrivedAt` once (a repeat changes nothing). That field is what the customer's tracking reads to reach stage 8,
 * the only stage where the delivery code is shown. A cancelled order or one that is not out for delivery is refused.
 */
export async function markArrived(partner: RiderPartner, orderId: string, now = Date.now()) {
  const store = db();
  return store.runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const verdict = planDeliveryAction(order, overlay, partner.id);
    if (!verdict.ok) reject(verdict);
    if (order.riderArrivedAt) return { arrived: true, arrivedAt: Number(order.riderArrivedAt) || now, changed: false };
    tx.update(ref, { riderArrivedAt: now, updatedAt: now, events: [...eventsOf(order), event(now, "Delivery partner arrived")] });
    auditEntry(tx, { orderId, partnerId: partner.id, action: "ARRIVED", from: OUT, to: OUT, now });
    return { arrived: true, arrivedAt: now, changed: true };
  }).then(async (outcome) => {
    if (outcome.changed) await notifyOrderEventDeferred(orderId, "arrived");
    return outcome;
  });
}

/**
 * "On the way to the customer": the partner has the order and has left for the drop. Only for an order assigned to them
 * that is out for delivery. Sets `riderDepartedAt` once (a repeat changes nothing and sends nothing), adds the order event
 * "Rider is on the way" and tells the customer once ("Your rider is on the way", push and inbox).
 */
export async function markDeparted(partner: RiderPartner, orderId: string, now = Date.now()) {
  const store = db();
  return store.runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const verdict = planDeliveryAction(order, overlay, partner.id);
    if (!verdict.ok) reject(verdict);
    if (order.riderDepartedAt) return { departed: true, departedAt: Number(order.riderDepartedAt) || now, changed: false };
    tx.update(ref, { riderDepartedAt: now, updatedAt: now, events: [...eventsOf(order), event(now, "Rider is on the way")] });
    auditEntry(tx, { orderId, partnerId: partner.id, action: "DEPARTED", from: OUT, to: OUT, now });
    return { departed: true, departedAt: now, changed: true };
  }).then(async (outcome) => {
    if (outcome.changed) await notifyOrderEventDeferred(orderId, "departed");
    return outcome;
  });
}

export type CodeOutcome = { delivered: true; order: ReturnType<typeof deliveryDetailsView>; earning: number; earningConfigured: boolean; cashAmount: number | null; lateMinutes: number } | { delivered: false; attemptsLeft: number; lockedMs: number };

/**
 * Completes the delivery with the customer's 4-digit code. Five wrong codes lock the order's code for 30 minutes. The
 * count is saved in the same transaction as the check. On success the order is DELIVERED and the code is removed.
 */
export async function completeWithCode(partner: RiderPartner, orderId: string, code: string, now = Date.now()): Promise<CodeOutcome> {
  const store = db();
  return store.runTransaction(async (tx): Promise<CodeOutcome> => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const verdict = planDeliveryAction(order, overlay, partner.id);
    if (!verdict.ok) reject(verdict);
    const { km, earn } = await readEarning(tx, order);
    const lock = codeOpen(order, now);
    if (lock.locked) {
      throw new RiderError("CODE_LOCKED", 423, "Too many wrong codes. Wait 30 minutes, or record a delivery exception.", Math.ceil(lock.retryAfterMs / 1000));
    }
    const dc = (order.deliveryCode ?? {}) as Doc;
    if (typeof dc.hash !== "string") throw new RiderError("NO_CODE", 409, "This delivery has no code yet. Ask staff or use the exception path.");

    if (cashPending(order)) throw new RiderError("PAYMENT_PENDING", 409, "Payment is not done yet. Take the customer's payment (cash, or the UPI QR) before you complete this delivery.");
    const correct = await timed("rider code: verify", () => verifySecret(code, dc.hash));
    if (!correct) {
      const prev: CodeState = { wrong: Number(dc.wrong) || 0, lockedUntil: Number(dc.lockedUntil) || 0 };
      const next = afterWrongCode(prev, now);
      // Lifetime cap: the 30-minute lock resets the count, so guesses are also counted for the whole order. After 15
      // wrong codes the code stays locked for 12 hours; staff can still close the order through the exception path.
      const totalWrong = (Number(dc.totalWrong) || 0) + 1;
      if (totalWrong >= CODE_LIFETIME_WRONG) next.lockedUntil = Math.max(next.lockedUntil, now + CODE_LIFETIME_LOCK_MS);
      tx.update(ref, { "deliveryCode.wrong": next.wrong, "deliveryCode.totalWrong": totalWrong, "deliveryCode.lockedUntil": next.lockedUntil });
      auditEntry(tx, { orderId, partnerId: partner.id, action: "CODE_WRONG", from: OUT, to: OUT, now, extra: { locked: next.lockedUntil > now } });
      return { delivered: false, attemptsLeft: CODE_MAX_WRONG - next.wrong, lockedMs: next.lockedUntil > now ? next.lockedUntil - now : 0 };
    }

    const from = str(order.status);
    // Over plan: the app asks the rider why (saveLateReason).
    const lateMinutes = tripLateMinutes(Number(order.riderDepartedAt) || Number(order.outForDeliveryAt) || 0, km === null ? null : etaMinutes(km), now);
    const patch: Doc = {
      status: DELIVERED,
      deliveredAt: now,
      ...(lateMinutes > 0 ? { deliveryLateMinutes: lateMinutes } : {}),
      updatedAt: now,
      "deliveryCode.wrong": 0,
      "deliveryCode.lockedUntil": 0,
      events: [...eventsOf(order), event(now, "Delivered with the customer's code")],
    };
    if (order.deliveryException) {
      // An exception raised earlier is closed by the code, and staff still see that it was raised.
      patch.deliveryException = { ...(order.deliveryException as Doc), status: "CLOSED_BY_CODE", closedAt: now };
    }
    tx.update(ref, patch);
    tx.delete(codes().doc(orderId));
    writeEarning(tx, orderId, partner.id, { km, earn }, now);
    auditEntry(tx, { orderId, partnerId: partner.id, action: "STATUS_CHANGED", from, to: DELIVERED, now, extra: { method: "CODE" } });
    return { delivered: true, lateMinutes, order: deliveryDetailsView({ ...order, ...patch }), earning: earn.amount, earningConfigured: earn.configured, cashAmount: order.cashCollectedAt && paymentView(order).method === "COD" ? cashTotal(order) : null };
  }).then(async (outcome) => {
    if (outcome.delivered) await afterDelivered(orderId, partner.id, `Delivery partner ${partner.id}`);
    return outcome;
  });
}

type Earned = { km: number | null; earn: { amount: number; configured: boolean } };

/** What this delivery pays the rider. The amount fixed when the rider accepted wins; an older order is priced now. */
export async function readEarning(tx: Transaction, order: Doc): Promise<Earned> {
  const rateSnap = await tx.get(db().collection("deliverySettings").doc("rates"));
  const rates = cleanRates(rateSnap.exists ? (rateSnap.data() as Doc) : null);
  const payoutSnap = await tx.get(db().collection("deliverySettings").doc("dispatch"));
  const payout = cleanPayout(payoutSnap.exists ? (payoutSnap.data() as Doc) : null);
  const vendorUid = str(order.vendorUid);
  const vendorSnap = vendorUid ? await tx.get(db().collection("vendorApplications").doc(`VAPP-${vendorUid}`)) : null;
  const pickupAt = coordsOf(vendorSnap?.exists ? (vendorSnap.data() as Doc) : null);
  const dropAt = coordsOf((order.shippingAddress ?? null) as Doc | null);
  const km = pickupAt && dropAt ? Math.round(haversineKm(pickupAt, dropAt) * 10) / 10 : null;
  const stored = storedEarning(order);
  return { km, earn: stored !== null ? { amount: stored, configured: storedConfigured(order) || stored > 0 } : resolveEarning(payout, rates, km) };
}

export function writeEarning(tx: Transaction, orderId: string, partnerId: string, { km, earn }: Earned, now: number): void {
  tx.set(db().collection("riderEarnings").doc(orderId), { orderId, partnerId, amount: earn.amount, configured: earn.configured, km, deliveredAt: now, week: weekKey(now), settled: false });
}

/** Follow-up of a delivery, by code or by staff. It runs after the answer has gone back: the delivery is already recorded. */
export async function afterDelivered(orderId: string, partnerId: string, actor: string): Promise<void> {
  if (partnerId) await recordPartnerEvent([partnerId], "delivered");
  await runAfter("rider delivered: follow-up", async () => {
    if (partnerId) await locations().doc(partnerId).delete().catch(() => undefined);
    await endLiveTrip(orderId);
    // A friend's first delivered order earns the referral reward (once per friend; never fails the delivery).
    await grantOnDelivered(firestoreRepo(db()), orderId, actor, Date.now());
  });
  await notifyOrderEventDeferred(orderId, "delivered");
  await runAfter("store: delivered", () => notifyStoreOfOrder(orderId, "delivered"));
  // Per-line settlement record (off unless admin_config/catalogPricing.recordLineSettlements is true; never throws).
  await runAfter("line settlement: delivered", () => recordDeliveredOrderLines(orderId));
}

/** Why a delivery ran late, from the rider who completed it. Kept once; a repeat changes nothing. For the team only. */
export async function saveLateReason(partner: RiderPartner, orderId: string, reason: unknown, note: unknown, now = Date.now()) {
  const why = readReason(RIDER_LATE_REASONS, reason, note);
  if (!why) throw new RiderError("INVALID_INPUT", 400, "Choose what took extra time.");
  await db().runTransaction(async (tx) => {
    const { ref, order } = await readOrder(tx, orderId);
    if (!order || str(order.deliveryPartnerId) !== partner.id) notFound();
    if (str(order.status) !== DELIVERED || !(Number(order.deliveryLateMinutes) > 0)) throw new RiderError("INVALID_STATE", 409, "This delivery was not late.");
    if (order.riderLateReason) return;
    tx.update(ref, {
      riderLateReason: { code: why.code, note: why.note, at: now },
      events: [...eventsOf(order), { ...event(now, `Delivered ${Number(order.deliveryLateMinutes)} min over plan: ${why.text}`), internal: true }],
    });
  });
  return { saved: true };
}

/**
 * The exception path: the customer cannot give the code. The order stays OUT_FOR_DELIVERY with an open exception for
 * staff to review. It is not a delivery. The partner can still complete the order with the code later.
 */
export async function recordException(partner: RiderPartner, orderId: string, reason: unknown, note: unknown, now = Date.now()) {
  if (typeof reason !== "string" || !(EXCEPTION_REASONS as readonly string[]).includes(reason)) {
    throw new RiderError("INVALID_INPUT", 400, "Choose why the delivery cannot be completed with a code.");
  }
  const store = db();
  return store.runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const verdict = planException(order, overlay, partner.id, reason);
    if (!verdict.ok) reject(verdict);
    const exception = {
      status: "OPEN",
      reason: reason as ExceptionReason,
      note: cleanNote(note),
      raisedAt: now,
      raisedByPartnerId: partner.id,
      raisedByName: partner.name,
    };
    tx.update(ref, { deliveryException: exception, updatedAt: now, events: [...eventsOf(order), event(now, reason === "PAYMENT_FAILED" ? "Customer could not pay at the door, waiting for staff review" : "Delivery exception raised, waiting for staff review")] });
    auditEntry(tx, { orderId, partnerId: partner.id, action: "EXCEPTION_RAISED", from: OUT, to: OUT, now, extra: { reason } });
    return { order: deliveryDetailsView({ ...order, deliveryException: exception }) };
  });
}

/** COD: records the cash the partner collected. The amount must equal the order total exactly. Written once. */
/** `staff` is set when GlowVai staff record the cash for a rider whose app does not work; the rider owes it all the same. */
export async function recordCash(partner: Pick<RiderPartner, "id" | "name">, orderId: string, amount: unknown, now = Date.now(), staff = "") {
  const store = db();
  // A door QR that may still be paid is closed first. If it was paid, cash is refused (ALREADY_PAID_BY_QR).
  const before = await orders().doc(orderId).get();
  if (before.exists && isAssignedTo(before.data() as Doc, partner.id)) {
    const guard = cashQrGuard(before.data() as Doc, now);
    if (guard === "PAID") throw new RiderError("ALREADY_PAID_BY_QR", 409, "The customer already paid by UPI QR. Do not take cash.");
    if (guard === "CLOSE_FIRST") {
      const closed = await closeAndSettle(orderId, now);
      if (closed.state === "PAID") throw new RiderError("ALREADY_PAID_BY_QR", 409, "The customer already paid by UPI QR. Do not take cash.");
      if (closed.review) throw new RiderError("QR_PAYMENT_REVIEW", 409, "A payment arrived on the QR that does not match the order. Do not take cash. Press the problem button.");
    }
  }
  return store.runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const collectionRef = collections().doc(orderId);
    const existing = await tx.get(collectionRef);
    const verdict = cashVerdict(order, overlay, partner.id, amount);
    if (!verdict.ok) reject(verdict);
    const split = splitOf(order);
    // After a split the cash part is already on file; the rest in cash adds to it. Otherwise one record per order.
    if (existing.exists && !split) throw new RiderError("ALREADY_RECORDED", 409, "Cash for this order is already recorded.");
    if (split && existing.exists) {
      tx.update(collectionRef, { amount: split.cashRupees + (amount as number), collectedAt: now });
    } else {
      tx.set(collectionRef, {
        orderId,
        partnerId: partner.id,
        partnerName: partner.name,
        method: "COD",
        amount,
        collectedAt: now,
      });
    }
    tx.update(ref, { cashCollectedAt: now, updatedAt: now, events: [...eventsOf(order), { ...event(now, `Cash collected: Rs ${amount}`), ...(staff ? { actor: "GlowVai" } : {}) }] });
    auditEntry(tx, { orderId, partnerId: partner.id, action: "CASH_COLLECTED", from: OUT, to: OUT, now, extra: { amount, ...(staff ? { actor: "staff", staff } : {}) } });
    return { cashCollected: true, amount };
  });
}

/**
 * COD split: the customer pays part in cash now and the rest by UPI QR. Records the cash part (whole rupees, above 0 and
 * below the total). The QR is then made for exactly the rest (the server works it out, never the app). The order can be
 * completed only when the QR is paid (or the rest is taken in cash).
 */
export async function recordSplitCash(partner: RiderPartner, orderId: string, amount: unknown, now = Date.now()) {
  return db().runTransaction(async (tx) => {
    const { ref, order, overlay } = await readOrder(tx, orderId);
    if (!order) notFound();
    const collectionRef = collections().doc(orderId);
    const existing = await tx.get(collectionRef);
    const verdict = splitVerdict(order, overlay, partner.id, amount, now);
    if (!verdict.ok) reject(verdict);
    if (existing.exists) throw new RiderError("ALREADY_RECORDED", 409, "Cash for this order is already recorded.");
    const cashRupees = amount as number;
    const total = cashTotal(order) as number;
    const qrRupees = total - cashRupees;
    tx.set(collectionRef, { orderId, partnerId: partner.id, partnerName: partner.name, method: "COD", amount: cashRupees, collectedAt: now, split: true });
    tx.update(ref, { codSplit: { cashRupees, qrRupees, at: now }, updatedAt: now, events: [...eventsOf(order), event(now, `Split payment: Rs ${cashRupees} cash, Rs ${qrRupees} to pay by UPI QR`)] });
    auditEntry(tx, { orderId, partnerId: partner.id, action: "CASH_SPLIT", from: OUT, to: OUT, now, extra: { cashRupees, qrRupees } });
    return { split: true as const, cashRupees, qrRupees };
  });
}

/** Sends the partner's position. Only while one of their orders is out for delivery. Stored as the last point only. */
export async function shareLocation(partnerId: string, lat: number, lng: number, accuracy: number | null, now = Date.now()): Promise<void> {
  const busy = await outWith(partnerId);
  if (busy.empty) throw new RiderError("NOT_ON_DELIVERY", 409, "Location is shared only while a delivery is out for delivery.");
  const batch = db().batch();
  batch.set(locations().doc(partnerId), locationDoc(partnerId, lat, lng, accuracy, now));
  for (const d of busy.docs) {
    const trip = liveTripDoc(d.data() as Doc, lat, lng, now, LOCATION_TTL_MS);
    if (trip) batch.set(db().collection(LIVE_TRIPS).doc(d.id), trip);
  }
  await batch.commit();
}

export async function stopLocation(partnerId: string): Promise<void> {
  const busy = await outWith(partnerId);
  await Promise.all([locations().doc(partnerId).delete(), ...busy.docs.map((d) => endLiveTrip(d.id))]);
}

/** The orders a rider is carrying now (2 at most by default). */
const outWith = (partnerId: string) => orders().where("deliveryPartnerId", "==", partnerId).where("status", "==", OUT).limit(5).get();

/** The trip is over: the customer's app stops seeing the rider. Never throws. */
export const endLiveTrip = (orderId: string): Promise<unknown> => db().collection(LIVE_TRIPS).doc(orderId).delete().catch(() => undefined);

async function ownOrder(uid: string, orderId: string) {
  const snap = await orders().doc(orderId).get();
  const order = snap.exists ? (snap.data() as Doc) : null;
  if (!order || order.userId !== uid) notFound();
  const overlay = await overlays().doc(orderId).get();
  return { order, overlay: overlay.exists ? (overlay.data() as Doc) : null };
}

/** Customer: the order's status and the rider's last point (rounded, fresh, only while out). Their own orders only. */
export async function customerTracking(uid: string, orderId: string, now = Date.now()) {
  const { order, overlay } = await ownOrder(uid, orderId);
  const partnerId = str(order.deliveryPartnerId);
  const locSnap = partnerId && str(order.status) === OUT ? await locations().doc(partnerId).get() : null;
  const status = str(overlay?.fulfilment).toUpperCase() === "CANCELLED" ? "CANCELLED" : str(order.status) || "PLACED";
  return {
    orderId,
    status,
    location: customerLocation(order, locSnap?.exists ? (locSnap.data() as Doc) : null, now),
    locationEverySeconds: 30,
  };
}

/** Customer: the plain delivery code, only while the order is out for delivery. Otherwise nothing is shown. */
export async function customerCode(uid: string, orderId: string, now = Date.now()) {
  const { order } = await ownOrder(uid, orderId);
  if (str(order.status) !== OUT) return { code: null, reason: str(order.status) === DELIVERED ? "DELIVERED" : "NOT_OUT_FOR_DELIVERY", locked: false };
  const dc = (order.deliveryCode ?? {}) as Doc;
  const lockedMs = codeLockRemaining({ wrong: Number(dc.wrong) || 0, lockedUntil: Number(dc.lockedUntil) || 0 }, now);
  const vault = await codes().doc(orderId).get();
  const code = vault.exists ? await openCode(vault.data(), orderId) : null;
  if (!code) return { code: null, reason: "NOT_AVAILABLE", locked: false };
  return { code, reason: null, locked: lockedMs > 0, lockedMinutes: lockedMs > 0 ? Math.ceil(lockedMs / 60_000) : 0 };
}

// Everything the delivery partner portal needs beyond the delivery steps in deliveries.ts: availability, the job list with
// store and drop details, accept and decline, failed delivery, proof photo, earnings, history, issue reports and profile.
// Every write is one transaction with an audit entry; nothing here logs a PIN, a code or a phone number.
import { readReason, RIDER_OFFLINE_REASONS } from "@/lib/shop/askedReasons";
import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { RiderError, NOT_FOUND_MESSAGE } from "./errors";
import type { RiderPartner } from "./auth";
import { ORDER_ID_RE } from "./assignments";
import { earningOfOrder, resolveEarning, storedConfigured, storedEarning, type PayoutRule } from "./payout";
import { readPayoutRule } from "./payoutStore";
import { failureEventText } from "./failedRules";
import { notifyOrderEventById } from "@/lib/shop/orderEvents";
import { recordPartnerEvent } from "./dispatch/statsStore";
import { orderStops } from "./dispatch/group";
import { routeBetween } from "@/lib/shop/routing";
import {
  OPEN_STATUSES, OUT, DELIVERED, DELIVERY_FAILED, DECLINE_REASONS, FAILURE_REASONS, ISSUE_TYPES, cleanNote, cleanRates, coordsOf, dropCoords, etaMinutes,
  haversineKm, istDay, mapLinks, maskPhone, maskPhoneLast4, paymentView, planAccept, planDecline, planDeliveryAction, validProof, weekKey, itemsCount,
  isCancelled, cashSummary, itemsList, customerPoint, roundedPoint, type Doc, type Rejection,
} from "./rules";

const orders = () => db().collection("orders");
const overlays = () => db().collection("admin_orders");
const partners = () => db().collection("deliveryPartners");
const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const reject = (v: Rejection): never => {
  throw new RiderError(v.code, v.status, v.message);
};
const notFound = (): never => {
  throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
};
const eventsOf = (o: Doc) => (Array.isArray(o.events) ? o.events : []);
const ev = (now: number, text: string) => ({ at: now, actor: "Delivery partner", event: text });
const checkId = (id: unknown): string => (typeof id === "string" && ORDER_ID_RE.test(id) ? id : notFound());
function audit(tx: Transaction, e: { orderId?: string; partnerId: string; action: string; now: number; extra?: Doc }) {
  tx.set(db().collection("riderAudit").doc(), { at: e.now, actor: "rider", orderId: e.orderId ?? null, partnerId: e.partnerId, action: e.action, ...(e.extra ?? {}) });
}

/** Store-to-customer km, one decimal (null when either end has no coordinates). */
function tripKm(order: Doc, store: Doc | null): number | null {
  const sp = coordsOf(store);
  const dp = dropCoords(order);
  return sp && dp ? Math.round(haversineKm(sp, dp) * 10) / 10 : null;
}

export async function readRates() {
  const s = await db().collection("deliverySettings").doc("rates").get();
  return cleanRates(s.exists ? (s.data() as Doc) : null);
}

/** Profile: first name, vehicle, masked phone, availability. */
export async function profileOf(partnerId: string) {
  const s = await partners().doc(partnerId).get();
  const d = (s.data() ?? {}) as Doc;
  return {
    firstName: str(d.name).trim().split(/\s+/)[0] ?? "",
    name: str(d.name),
    vehicle: str(d.vehicle),
    phoneMasked: maskPhoneLast4(d.phoneLast4),
    online: d.online === true,
  };
}

/** Online or offline. The partner must be active (riderFrom already refuses a suspended partner). Going offline is always allowed.
 *  The app sends why (lib/shop/askedReasons.ts); older installed apps do not, and may still go offline. */
export async function setOnline(partner: RiderPartner, online: unknown, reasonIn?: unknown, noteIn?: unknown, now = Date.now()) {
  if (typeof online !== "boolean") throw new RiderError("INVALID_INPUT", 400, "Choose online or offline.");
  const why = online ? null : readReason(RIDER_OFFLINE_REASONS, reasonIn, noteIn);
  if (!online && reasonIn !== undefined && !why) throw new RiderError("INVALID_INPUT", 400, "Choose why you are going offline.");
  const ref = partners().doc(partner.id);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || (snap.data() as Doc).active !== true) throw new RiderError("SUSPENDED", 403, "Your account is not active. Contact GlowVai support.");
    tx.update(ref, { online, onlineChangedAt: now, lastSeenAt: now, offlineReason: why?.text ?? null });
    audit(tx, { partnerId: partner.id, action: online ? "WENT_ONLINE" : "WENT_OFFLINE", now, extra: why ? { reason: why.code, note: why.note } : undefined });
  });
  return { online };
}

/** One job card. The drop address and full phone are shown only after pickup; before it only the area and a masked phone. */
function jobView(order: Doc, overlay: Doc | null, store: Doc | null, rates: ReturnType<typeof cleanRates>, payout: PayoutRule) {
  const a = (order.shippingAddress ?? {}) as Doc;
  const status = str(order.status);
  const picked = status === OUT;
  const payment = paymentView(order);
  const exception = (order.deliveryException ?? null) as Doc | null;
  const pickupC = coordsOf(store);
  const dropC = coordsOf(a);
  const km = pickupC && dropC ? Math.round(haversineKm(pickupC, dropC) * 10) / 10 : null;
  const storeAddress = [str(store?.streetAddress), str(store?.city), str(store?.pincode)].filter(Boolean).join(", ");
  const phone = str(order.customerPhone) || str(a.phoneNumber);
  const dropText = [str(a.fullAddress) || str(a.streetAddress), str(a.landmark), str(a.area), str(a.city), str(a.pincode)].filter(Boolean).join(", ");
  const drop: Doc = { area: str(a.area), pincode: str(a.pincode), phoneMasked: maskPhone(phone) };
  if (picked) {
    Object.assign(drop, {
      firstName: (str(order.customerName) || str(a.recipientName)).trim().split(/\s+/)[0] ?? "",
      address: dropText,
      landmark: str(a.landmark),
      // The customer's note for the delivery partner ("leave at the gate"); shown after pickup like the address.
      note: str(order.deliveryInstructions).slice(0, 200),
      phone: /^[6-9]\d{9}$/.test(phone) ? phone : null,
      maps: mapLinks(dropText, dropC),
      point: customerPoint(order),
    });
  }
  const earn = earningOfOrder(order, payout, rates, km);
  return {
    orderId: str(order.orderId),
    status,
    itemsCount: itemsCount(order),
    payment,
    accepted: Boolean(order.riderAcceptedAt) || picked,
    pickedUp: picked,
    departed: Boolean(order.riderDepartedAt),
    arrived: Boolean(order.riderArrivedAt),
    items: itemsList(order),
    cashCollected: Boolean(order.cashCollectedAt),
    exceptionOpen: Boolean(exception && str(exception.status) === "OPEN"),
    exceptionKind: exception ? str(exception.kind) || "CODE" : "",
    assignedAt: num(order.assignedAt) || null,
    pickup: {
      storeName: str(store?.storeName) || "Store",
      address: storeAddress,
      phone: str(store?.contactNumber) || null,
      point: roundedPoint(pickupC),
      maps: mapLinks(`${str(store?.storeName)} ${storeAddress}`.trim(), pickupC),
    },
    drop,
    distanceKm: km,
    etaMin: km !== null ? etaMinutes(km) : null,
    earning: earn.amount,
    earningConfigured: earn.configured,
    cancelled: isCancelled(order, overlay),
  };
}

export async function listJobs(partnerId: string) {
  const per = await Promise.all(OPEN_STATUSES.map((s) => orders().where("deliveryPartnerId", "==", partnerId).where("status", "==", s).limit(100).get()));
  const docs = per.flatMap((s) => s.docs);
  const [rates, payout] = await Promise.all([readRates(), readPayoutRule()]);
  const overlaySnaps = docs.length ? await db().getAll(...docs.map((d) => overlays().doc(d.id))) : [];
  const uids = [...new Set(docs.map((d) => str(d.get("vendorUid"))).filter(Boolean))];
  const storeSnaps = uids.length ? await db().getAll(...uids.map((u) => db().collection("vendorApplications").doc(`VAPP-${u}`))) : [];
  const stores = new Map(uids.map((u, i) => [u, storeSnaps[i]?.exists ? (storeSnaps[i].data() as Doc) : null]));
  const jobs = docs
    .map((d, i) => ({ d, o: overlaySnaps[i]?.exists ? (overlaySnaps[i].data() as Doc) : null }))
    .sort((a, b) => num(a.d.get("createdAt")) - num(b.d.get("createdAt")))
    .map(({ d, o }) => jobView({ ...(d.data() as Doc), orderId: d.id }, o, stores.get(str(d.get("vendorUid"))) ?? null, rates, payout))
    .filter((j) => !j.cancelled);
  return inStopOrder(jobs, docs.map((d) => ({ id: d.id, data: d.data() as Doc })), stores);
}

/** With two or more deliveries the drops come in the shortest order, numbered (`stop`). Road times when they are known. A ride
 *  with a place missing keeps the order it had. */
async function inStopOrder<T extends { orderId: string }>(jobs: T[], docs: { id: string; data: Doc }[], stores: Map<string, Doc | null>): Promise<(T & { stop?: { number: number; of: number } })[]> {
  if (jobs.length < 2) return jobs;
  const drops = jobs.map((job) => {
    const order = docs.find((d) => d.id === job.orderId)!.data;
    return { job, point: dropCoords(order), store: coordsOf(stores.get(str(order.vendorUid)) ?? null) };
  });
  const pickup = drops[0].store;
  if (!pickup || drops.some((d) => !d.point)) return jobs;
  const places = [pickup, ...drops.map((d) => d.point!)];
  const times = new Map<string, number>();
  const id = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => `${a.lat},${a.lng}>${b.lat},${b.lng}`;
  await Promise.all(places.flatMap((a) => places.slice(1).filter((b) => b !== a).map(async (b) => {
    const road = await routeBetween(a, b).catch(() => null);
    times.set(id(a, b), road ? road.durationMin : (haversineKm(a, b) / 20) * 60);
  })));
  const ordered = orderStops(pickup, drops.map((d) => ({ job: d.job, point: d.point! })), (a, b) => times.get(id(a, b)) ?? 0);
  return ordered.map((s, i) => ({ ...s.job, stop: { number: i + 1, of: ordered.length } }));
}

export async function acceptJob(partner: RiderPartner, orderIdIn: unknown, now = Date.now()) {
  const orderId = checkId(orderIdIn);
  const [payout, rates] = await Promise.all([readPayoutRule(now), readRates()]);
  let counted = false;
  const result = await db().runTransaction(async (tx) => {
    const [snap, ov] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId));
    if (!snap.exists) return notFound();
    const order = snap.data() as Doc;
    const v = planAccept(order, ov.exists ? (ov.data() as Doc) : null, partner.id);
    if (!v.ok) return reject(v);
    const vendorUid = str(order.vendorUid);
    const needsEarning = v.transition && storedEarning(order) === null;
    const storeSnap = needsEarning && vendorUid ? await tx.get(db().collection("vendorApplications").doc(`VAPP-${vendorUid}`)) : null;
    counted = v.transition === true;
    if (v.transition) {
      // Written once, here: a later rate change never alters an accepted order.
      const earn = needsEarning ? resolveEarning(payout, rates, tripKm(order, storeSnap?.exists ? (storeSnap.data() as Doc) : null)) : null;
      tx.update(snap.ref, { ...(earn ? { "dispatch.rider.riderEarning": earn.amount, "dispatch.rider.earningConfigured": earn.configured } : {}), riderAcceptedAt: now, updatedAt: now, events: [...eventsOf(order), ev(now, "Delivery partner accepted the delivery")] });
      audit(tx, { orderId, partnerId: partner.id, action: "ACCEPTED", now });
    }
    return { accepted: true };
  });
  if (counted) await recordPartnerEvent([partner.id], "accepted");
  return result;
}

/** Decline: the order goes back to "unassigned" for staff, with the reason kept in riderDeclines and the audit. */
export async function declineJob(partner: RiderPartner, orderIdIn: unknown, reason: unknown, note: unknown, now = Date.now()) {
  const orderId = checkId(orderIdIn);
  if (typeof reason !== "string" || !(DECLINE_REASONS as readonly string[]).includes(reason)) throw new RiderError("INVALID_INPUT", 400, "Choose a reason for declining.");
  const result = await db().runTransaction(async (tx) => {
    const [snap, ov] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId));
    if (!snap.exists) return notFound();
    const order = snap.data() as Doc;
    const v = planDecline(order, ov.exists ? (ov.data() as Doc) : null, partner.id);
    if (!v.ok) return reject(v);
    const declines = Array.isArray(order.riderDeclines) ? order.riderDeclines : [];
    tx.update(snap.ref, {
      deliveryPartnerId: null,
      deliveryPartnerName: null,
      assignedAt: null,
      riderAcceptedAt: null,
      updatedAt: now,
      riderDeclines: [...declines, { partnerId: partner.id, partnerName: partner.name, reason, note: cleanNote(note), at: now }].slice(-10),
      events: [...eventsOf(order), ev(now, "Delivery partner declined, waiting for another partner")],
    });
    audit(tx, { orderId, partnerId: partner.id, action: "DECLINED", now, extra: { reason } });
    return { declined: true };
  });
  await recordPartnerEvent([partner.id], "declined");
  return result;
}

/** Failed delivery with a reason: the order stays out for delivery with an OPEN exception staff must review. */
export async function failDelivery(partner: RiderPartner, orderIdIn: unknown, reason: unknown, note: unknown, now = Date.now()) {
  const orderId = checkId(orderIdIn);
  if (typeof reason !== "string" || !(FAILURE_REASONS as readonly string[]).includes(reason)) throw new RiderError("INVALID_INPUT", 400, "Choose why the delivery failed.");
  const clean = cleanNote(note);
  if (reason === "OTHER" && clean.length < 3) throw new RiderError("INVALID_INPUT", 400, "Add a short note about what happened.");
  return db().runTransaction(async (tx) => {
    const [snap, ov] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId));
    if (!snap.exists) return notFound();
    const order = snap.data() as Doc;
    // Also after an open code or payment problem: the parcel must be able to go back. The timeline keeps the earlier problem.
    const v = planDeliveryAction(order, ov.exists ? (ov.data() as Doc) : null, partner.id);
    if (!v.ok) return reject(v);
    tx.update(snap.ref, {
      status: DELIVERY_FAILED,
      deliveryFailedAt: now,
      deliveryAttempts: (Number(order.deliveryAttempts) || 0) + 1,
      riderArrivedAt: null,
      deliveryException: { status: "OPEN", kind: "FAILED_DELIVERY", reason, note: clean, raisedAt: now, raisedByPartnerId: partner.id, raisedByName: partner.name },
      updatedAt: now,
      events: [...eventsOf(order), { ...ev(now, failureEventText(reason)), status: DELIVERY_FAILED }],
    });
    audit(tx, { orderId, partnerId: partner.id, action: "DELIVERY_FAILED", now, extra: { reason } });
    return { failed: true };
  }).then(async (out) => {
    await db().collection("riderLocations").doc(partner.id).delete().catch(() => undefined);
    await db().collection("liveTrips").doc(orderId).delete().catch(() => undefined);
    await recordPartnerEvent([partner.id], "failed");
    await notifyOrderEventById(orderId, "delivery_failed");
    return out;
  });
}

/** Optional proof photo: one small JPEG data URL, stored under the order (no Firebase Storage on the Spark plan). */
export async function saveProof(partner: RiderPartner, orderIdIn: unknown, dataUrl: unknown, now = Date.now()) {
  const orderId = checkId(orderIdIn);
  if (!validProof(dataUrl)) throw new RiderError("INVALID_INPUT", 400, "Send a small JPEG photo (under 100 KB).");
  const snap = await orders().doc(orderId).get();
  const order = snap.exists ? (snap.data() as Doc) : null;
  if (!order || str(order.deliveryPartnerId) !== partner.id) return notFound();
  await orders().doc(orderId).collection("riderProof").doc("latest").set({ dataUrl, at: now, partnerId: partner.id });
  await db().collection("riderAudit").add({ at: now, actor: "rider", orderId, partnerId: partner.id, action: "PROOF_SAVED" });
  return { saved: true };
}

// The totals need every row. Only rows that exist are read.
const MONEY_ROWS = 5000;

/** Earnings: today, this week, last 7 days, and the ledger of unsettled and settled amounts. */
export async function earningsOf(partnerId: string, now = Date.now()) {
  const [snap, cashSnap] = await Promise.all([
    db().collection("riderEarnings").where("partnerId", "==", partnerId).limit(MONEY_ROWS).get(),
    db().collection("riderCollections").where("partnerId", "==", partnerId).limit(MONEY_ROWS).get(),
  ]);
  const rows = snap.docs.map((d) => d.data() as Doc).sort((a, b) => num(b.deliveredAt) - num(a.deliveredAt));
  const today = istDay(now);
  const week = weekKey(now);
  const sum = (xs: Doc[]) => Math.round(xs.reduce((t, r) => t + num(r.amount), 0) * 100) / 100;
  const days: { day: string; jobs: number; amount: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = istDay(now - i * 86_400_000);
    const rs = rows.filter((r) => istDay(num(r.deliveredAt)) === day);
    days.push({ day, jobs: rs.length, amount: sum(rs) });
  }
  const thisWeek = rows.filter((r) => r.week === week);
  return {
    today: { jobs: rows.filter((r) => istDay(num(r.deliveredAt)) === today).length, amount: days[6].amount },
    week: { jobs: thisWeek.length, amount: sum(thisWeek) },
    unsettled: sum(rows.filter((r) => r.settled !== true)),
    settled: sum(rows.filter((r) => r.settled === true)),
    days,
    // COD cash the partner holds for GlowVai: collected, handed in (recorded by staff), and what is left to deposit.
    cash: cashSummary(cashSnap.docs.map((d) => d.data() as Doc)),
    recent: rows.slice(0, 20).map((r) => ({ orderId: str(r.orderId), amount: num(r.amount), earning: Math.round(num(r.amount)), earningConfigured: r.configured === true || num(r.amount) > 0, at: num(r.deliveredAt), settled: r.settled === true })),
    // True when a payout rule (or the older per-delivery rate) is set; false means "ask GlowVai", not "you earned nothing".
    earningConfigured: rows.some((r) => r.configured === true || num(r.amount) > 0) || (await earningRuleSet()),
  };
}

/** Whether the owner has set any rider pay at all (new payout rule or the older per-delivery rate). */
async function earningRuleSet(): Promise<boolean> {
  const [payout, rates] = await Promise.all([readPayoutRule(), readRates()]);
  return resolveEarning(payout, rates, 1).configured;
}

export async function historyOf(partnerId: string) {
  const snap = await orders().where("deliveryPartnerId", "==", partnerId).where("status", "==", DELIVERED).orderBy("__name__", "desc").limit(60).get();
  const paid = snap.docs.length ? await db().getAll(...snap.docs.map((d) => db().collection("riderEarnings").doc(d.id))) : [];
  const paidBy = new Map(paid.filter((p) => p.exists && p.get("partnerId") === partnerId).map((p) => [p.id, p.data() as Doc]));
  return snap.docs
    .map((d) => {
      const o = d.data() as Doc;
      const a = (o.shippingAddress ?? {}) as Doc;
      const row = paidBy.get(d.id);
      const stored = storedEarning(o);
      const earning = row ? Math.round(num(row.amount)) : (stored ?? 0);
      const earningConfigured = row ? row.configured === true || earning > 0 : stored !== null && (storedConfigured(o) || stored > 0);
      return { orderId: d.id, deliveredAt: num(o.deliveredAt), itemsCount: itemsCount(o), area: str(a.area), earning, earningConfigured, cash: paymentView(o).method === "COD" ? num((o.pricing as Doc | undefined)?.grandTotal) : 0 };
    })
    .sort((a, b) => b.deliveredAt - a.deliveredAt);
}

/** The partner's own reports. `answer` is what staff wrote for the partner; an internal note is never copied. */
export async function issuesOf(partnerId: string) {
  const snap = await db().collection("riderIssues").where("partnerId", "==", partnerId).limit(60).get();
  return snap.docs
    .map((d) => {
      const i = d.data() as Doc;
      return { id: d.id, at: num(i.at), type: str(i.type), orderId: str(i.orderId) || null, note: str(i.note), resolved: i.status === "RESOLVED", resolvedAt: num(i.resolvedAt) || null, answer: str(i.partnerAnswer).slice(0, 500) || null };
    })
    .sort((a, b) => b.at - a.at)
    .slice(0, 20);
}

export async function reportIssue(partner: RiderPartner, type: unknown, orderIdIn: unknown, note: unknown, now = Date.now()) {
  if (typeof type !== "string" || !(ISSUE_TYPES as readonly string[]).includes(type)) throw new RiderError("INVALID_INPUT", 400, "Choose what the problem is about.");
  const text = cleanNote(note);
  if (text.length < 5) throw new RiderError("INVALID_INPUT", 400, "Describe the problem in a few words.");
  let orderId: string | null = null;
  if (orderIdIn !== undefined && orderIdIn !== null && orderIdIn !== "") {
    orderId = checkId(orderIdIn);
    const o = await orders().doc(orderId).get();
    if (!o.exists || str(o.get("deliveryPartnerId")) !== partner.id) return notFound();
  }
  const ref = db().collection("riderIssues").doc();
  await ref.set({ at: now, partnerId: partner.id, partnerName: partner.name, type, orderId, note: text, status: "OPEN" });
  return { reported: true, id: ref.id };
}

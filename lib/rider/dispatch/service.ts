// Automatic dispatch, wired to Firestore. Offers a ready order to riders in waves, lets the first accept win, and advances the
// waves lazily (on rider polls and offers reads: there is no cron). Staff keep full manual control (assign, target, re-run).
// Writes are transactions with a riderAudit entry. Nothing here logs a name, phone, address or token.
import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { notifyRiderOfOrder } from "@/lib/shop/roleNotify";
import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { parseVendorPushToken } from "@/lib/vendor/pushToken";
import { planTokenSave, tokenHash } from "@/lib/shop/notifications/policy";
import { RiderError, NOT_FOUND_MESSAGE } from "../errors";
import type { RiderPartner } from "../auth";
import { applicationIdFor } from "../application";
import { ORDER_ID_RE } from "../assignments";
import { readRates } from "../portal";
import { resolveEarning } from "../payout";
import { readPayoutRule } from "../payoutStore";
import { claimPushToken } from "@/lib/shop/pushTokenOwner";
import { cashSummary, coordsOf, dropCoords, haversineKm, OPEN_STATUSES, paymentView, roundCoord, validCoords, DECLINE_REASONS, type Doc } from "../rules";
import {
  advance, cleanDispatchSettings, DISPATCHABLE_STATUSES, EMPTY_STATE, needsEvaluation, offerStatus, alreadyAcceptedBy, offerView, rankRiders, riderBlock, riderStateOf, stateDoc, isReadyUnassigned,
  RIDER_PUSH_TOKEN_MAX, TARGET_SECONDS_MAX, str, type DispatchSettings, type OfferView, type OrderCtx, type RiderRec, restDeclines, canDecline, FAST_REOFFERS, mayAskRiders, silentRiders,
} from "./logic";
import { notifyRiderOffer } from "./notify";
import { GROUP_MAX, canJoinTrip } from "./group";
import { readDeliveryRules } from "@/lib/delivery/rulesStore";
import { ACCEPT_SECONDS_DEFAULT } from "@/lib/delivery/rules";
import { candidateOf, rankPartners, waveOrder, type RankedPartner } from "./score";
import { readPartnerRates, recordPartnerEvent } from "./statsStore";
import { runAfter } from "@/lib/shop/timing";
import { readReason, RIDER_PASS_REASONS } from "@/lib/shop/askedReasons";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { askInRounds } from "@/lib/shop/keepOffering";
import { ringCheckDue } from "@/lib/vendor/offerRing";
import { rideHeldUntil } from "@/lib/vendor/offerWindow";
import { closeIncidents, noteDecline, raise } from "@/lib/shop/watch";
import { MISSED_ROUNDS, noRiderText } from "@/lib/shop/watchRules";

const orders = () => db().collection("orders");
const overlays = () => db().collection("admin_orders");
const partners = () => db().collection("deliveryPartners");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// ---- settings (deliverySettings/dispatch, edited in the admin), cached 30 s per server instance
let settingsCache: { at: number; value: DispatchSettings } | null = null;
export async function readDispatchSettings(now = Date.now()): Promise<DispatchSettings> {
  if (settingsCache && now - settingsCache.at < 30_000) return settingsCache.value;
  let doc: Doc = {};
  try {
    const s = await db().collection("deliverySettings").doc("dispatch").get();
    if (s.exists) doc = s.data() as Doc;
  } catch {
    // Unreadable settings: safe defaults.
  }
  // The delivery rules (one document for the owner's numbers) go over the dispatch settings where they say something.
  const rules = await readDeliveryRules(db(), now);
  const value = cleanDispatchSettings({
    ...(rules.oneRiderAtATime ? { wave1Size: 1, wave2Size: 1 } : {}),
    ...doc,
    waveSeconds: rules.acceptSeconds ?? doc.waveSeconds ?? ACCEPT_SECONDS_DEFAULT,
  });
  if (rules.groupingEnabled) value.maxOpenDeliveries = Math.max(value.maxOpenDeliveries, GROUP_MAX);
  settingsCache = { at: now, value };
  return value;
}

// ---- riders
const cashCache = new Map<string, { at: number; balance: number }>();
async function cashBalanceOf(id: string, now: number): Promise<number | null> {
  const hit = cashCache.get(id);
  if (hit && now - hit.at < 30_000) return hit.balance;
  try {
    const snap = await db().collection("riderCollections").where("partnerId", "==", id).limit(5000).get();
    const balance = cashSummary(snap.docs.map((d) => d.data() as Doc)).balance;
    cashCache.set(id, { at: now, balance });
    return balance;
  } catch {
    return null; // the cash rule is skipped when it cannot be computed
  }
}

/** Open deliveries per rider, and the riders who do not answer an order that is waiting. */
async function openCounts(): Promise<{ counts: Map<string, number>; held: Map<string, Doc[]>; silent: Set<string> }> {
  const snaps = await Promise.all(OPEN_STATUSES.map((s) => orders().where("status", "==", s).limit(400).get()));
  const counts = new Map<string, number>();
  const silent = new Set<string>();
  const held = new Map<string, Doc[]>();
  for (const snap of snaps) for (const d of snap.docs) {
    const p = str(d.get("deliveryPartnerId"));
    if (p) {
      counts.set(p, (counts.get(p) ?? 0) + 1);
      held.set(p, [...(held.get(p) ?? []), d.data() as Doc]);
    }
    else for (const id of silentRiders(riderStateOf(d.data() as Doc))) silent.add(id);
  }
  return { counts, held, silent };
}

function recOf(id: string, x: Doc, approved: boolean, openCount: number): RiderRec {
  return {
    id,
    name: str(x.name),
    active: x.active === true,
    source: str(x.source),
    approved,
    online: x.online === true,
    lastSeenAt: num(x.lastSeenAt) || null,
    servicePincodes: arr(x.servicePincodes).map(String).filter(Boolean),
    lat: typeof x.lastLat === "number" ? x.lastLat : null,
    lng: typeof x.lastLng === "number" ? x.lastLng : null,
    locAt: num(x.lastLocAt) || null,
    idleSince: num(x.lastAssignedAt) || num(x.onlineChangedAt),
    onlineSince: num(x.onlineChangedAt),
    openCount,
    cashBalance: null,
  };
}

async function approvals(docs: { id: string; data: Doc }[]): Promise<Map<string, boolean>> {
  const signup = docs.filter((d) => str(d.data.source) === "rider-signup");
  const out = new Map<string, boolean>();
  if (signup.length) {
    const snaps = await db().getAll(...signup.map((d) => db().collection("admin_riders").doc(applicationIdFor(d.id))));
    snaps.forEach((s, i) => {
      const r = (s.exists ? s.data() : {}) as Doc;
      out.set(signup[i].id, str(r.applicationStatus).toUpperCase() === "APPROVED" && str(r.operationalStatus).toUpperCase() !== "SUSPENDED");
    });
  }
  return out;
}

/** Every rider who is on duty, with approval and open-delivery counts. One partner read, one overlay read, three order reads. */
export async function loadOnlineRiders(): Promise<RiderRec[]> {
  const [snap, { counts, held, silent }] = await Promise.all([partners().where("online", "==", true).limit(200).get(), openCounts()]);
  const docs = snap.docs.filter((d) => d.get("active") === true).map((d) => ({ id: d.id, data: d.data() as Doc }));
  const ok = await approvals(docs);
  return docs.map((d) => ({ ...recOf(d.id, d.data, ok.get(d.id) ?? true, counts.get(d.id) ?? 0), silent: silent.has(d.id), held: held.get(d.id) ?? [] }));
}

async function loadStore(vendorUid: string): Promise<Doc | null> {
  if (!vendorUid) return null;
  const s = await db().collection("vendorApplications").doc(`VAPP-${vendorUid}`).get();
  return s.exists ? (s.data() as Doc) : null;
}

/** Store-to-customer distance in km (one decimal), the same value the offer showed. */
export function tripKmOf(order: Doc, store: Doc | null): number | null {
  const sp = coordsOf(store);
  const dp = dropCoords(order);
  return sp && dp ? Math.round(haversineKm(sp, dp) * 10) / 10 : null;
}

const ctxOf = (order: Doc, store: Doc | null): OrderCtx => ({
  dropPincode: str(((order.shippingAddress ?? {}) as Doc).pincode).trim(),
  storePincode: str(store?.pincode).trim(),
  cod: paymentView(order).method === "COD",
});

// ---- the dispatcher
export interface RunOptions {
  /** Forget the earlier offer (declines, waves, exhausted) and start again. */
  reset?: boolean;
  /** Offer to one rider for a while (staff). */
  target?: { partnerId: string; seconds: number };
  riders?: RiderRec[];
  actor?: string;
}

export interface RunResult {
  changed: boolean;
  wave: number;
  offered: number;
  exhausted: boolean;
}

const NOOP: RunResult = { changed: false, wave: 0, offered: 0, exhausted: false };

/**
 * Looks at one order and, when it is due, offers it to the next wave. Safe to call often: it changes nothing while a wave is
 * running. Throws only for a staff target that cannot be used.
 */
export async function runDispatch(orderId: string, opts: RunOptions = {}, now = Date.now()): Promise<RunResult> {
  if (!ORDER_ID_RE.test(orderId)) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  const [snap, ov] = await db().getAll(orders().doc(orderId), overlays().doc(orderId));
  if (!snap.exists) throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  const first = snap.data() as Doc;
  const firstOverlay = ov.exists ? (ov.data() as Doc) : null;
  if (!isReadyUnassigned(first, firstOverlay)) {
    if (opts.target || opts.reset) throw new RiderError("INVALID_STATE", 409, "Only an order that is ready for pickup and has no rider can be offered.");
    return NOOP;
  }
  if (!opts.target && !opts.reset && !mayAskRiders(first, firstOverlay, now)) return NOOP;
  const s0 = opts.reset ? EMPTY_STATE : restDeclines(riderStateOf(first), now);
  if (!opts.reset && !opts.target && !needsEvaluation(s0, now)) return NOOP;

  const settings = await readDispatchSettings(now);
  const store = await loadStore(str(first.vendorUid));
  const ctx = ctxOf(first, store);
  const riders = opts.riders ?? (await loadOnlineRiders());

  let target: RiderRec | null = null;
  if (opts.target) {
    target = riders.find((r) => r.id === opts.target!.partnerId) ?? null;
    if (!target || riderBlock(target, ctx, { ...settings, maxOpenDeliveries: 99 }, [], now, { ignoreFreshness: true }) !== null) {
      throw new RiderError("PARTNER_UNAVAILABLE", 409, "That rider is not active, approved and on duty for this order's area.");
    }
  }

  // With grouping on, a rider who holds orders is asked only when this one can ride with them.
  const rules = await readDeliveryRules(db(), now);
  const joins = (r: RiderRec) => !rules.groupingEnabled || r.openCount === 0 || canJoinTrip(first, r.held ?? [], coordsOf(store), rules, now);
  const pool = riders.filter((r) => riderBlock(r, ctx, settings, s0.declinedBy, now) === null && joins(r));
  const withCash = ctx.cod ? await Promise.all(pool.map(async (r) => ({ ...r, cashBalance: await cashBalanceOf(r.id, now) }))) : pool;
  const ranked = rankRiders(withCash.filter((r) => riderBlock(r, ctx, settings, s0.declinedBy, now) === null), coordsOf(store), now);
  // A trip the order fits goes first: one ride instead of two.
  if (rules.groupingEnabled) ranked.sort((a, b) => Number(b.openCount > 0) - Number(a.openCount > 0));
  const byId = new Map(riders.map((r) => [r.id, r]));
  // Phase 5: the score is always worked out (and recorded below); it only decides the wave order when the flag is on.
  let scored: RankedPartner[] = [];
  let waveIds = ranked.map((r) => r.id);
  if (!opts.target && ranked.length > 0) {
    try {
      const rates = await readPartnerRates(ranked.map((r) => r.id));
      scored = rankPartners(ranked.map((r) => candidateOf(r, coordsOf(store), now, settings.cashLimit, rates.get(r.id) ?? null)));
      waveIds = waveOrder(waveIds, scored, settings.rankingEnabled);
    } catch {
      scored = [];
      waveIds = ranked.map((r) => r.id); // scoring must never stop dispatch
    }
  }

  const out = await db().runTransaction(async (tx) => {
    const [o, over] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId));
    const order = (o.data() ?? {}) as Doc;
    if (!isReadyUnassigned(order, over.exists ? (over.data() as Doc) : null)) return null;
    const s = opts.reset ? EMPTY_STATE : restDeclines(riderStateOf(order), now);
    let state = s;
    let newly: string[] = [];
    let newlyExhausted = false;
    if (opts.target) {
      state = { ...s, targetPartnerId: opts.target.partnerId, targetUntil: now + Math.min(Math.max(opts.target.seconds, 10), TARGET_SECONDS_MAX) * 1000, exhausted: false };
      delete state.exhaustedAt;
      if (!state.offeredTo.includes(opts.target.partnerId)) state = { ...state, offeredTo: [...state.offeredTo, opts.target.partnerId] };
      newly = [opts.target.partnerId];
      // The offer window of a targeted offer is the target window; the waves start after it.
      state = { ...state, waveEndsAt: state.targetUntil ?? now, waveStartedAt: now, wave: Math.max(state.wave, 0) };
    } else {
      if (!opts.reset && !needsEvaluation(s, now)) return null;
      const adv = advance(s, waveIds, settings, now);
      state = adv.state;
      newly = adv.newlyOffered;
      newlyExhausted = adv.newlyExhausted;
      delete state.targetPartnerId;
      delete state.targetUntil;
    }
    tx.update(o.ref, { "dispatch.rider": stateDoc(state) });
    // The slow rounds can go on for hours: they are not written to the audit one by one.
    const quiet = (state.reoffers ?? 0) > FAST_REOFFERS;
    if (newlyExhausted) {
      tx.set(overlays().doc(orderId), { dispatchNote: "No rider has accepted this delivery yet. Riders are still being asked; you can also assign one.", dispatchExhaustedAt: now }, { merge: true });
      if (!quiet) tx.set(db().collection("riderAudit").doc(), { at: now, actor: "dispatch", orderId, partnerId: null, action: "DISPATCH_EXHAUSTED", wave: state.wave, offered: state.offeredTo.length });
    } else if (newly.length) {
      if (s.exhausted) tx.set(overlays().doc(orderId), { dispatchNote: null, dispatchExhaustedAt: null }, { merge: true });
      if (!quiet) tx.set(db().collection("riderAudit").doc(), {
        at: now, actor: opts.actor ? `Staff ${opts.actor}` : "dispatch", orderId, partnerId: opts.target?.partnerId ?? null,
        action: opts.target ? "OFFER_TARGETED" : opts.reset ? "DISPATCH_RESET" : "OFFER_WAVE", wave: state.wave, offered: newly.length,
      });
    } else if (opts.reset) {
      tx.set(db().collection("riderAudit").doc(), { at: now, actor: `Staff ${opts.actor ?? ""}`.trim(), orderId, partnerId: null, action: "DISPATCH_RESET", wave: state.wave, offered: 0 });
    }
    return { order: { ...order, dispatch: { ...((order.dispatch ?? {}) as Doc), rider: stateDoc(state) } }, state, newly, firstAsked: newly.filter((id) => !s.offeredTo.includes(id)), exhausted: state.exhausted, newlyExhausted };
  });
  if (!out) return NOOP;

  // Nobody to ask, everyone said no, or everyone was asked again and again: the team is told.
  const { offeredTo, declinedBy: saidNo, reoffers = 0 } = out.state;
  if (!opts.target && ((out.newlyExhausted && offeredTo.every((id) => saidNo.includes(id))) || (reoffers >= MISSED_ROUNDS && out.newly.length > 0))) {
    const why: Record<string, number> = {};
    for (const r of riders) {
      const block = riderBlock(r, ctx, settings, saidNo, now);
      if (block) why[block] = (why[block] ?? 0) + 1;
    }
    const names = offeredTo.map((id) => byId.get(id)?.name ?? "").filter(Boolean).slice(0, 10).join(", ");
    const since = num(first.vendorPackedAt) || num(first.vendorReadyAt) || now;
    await raise(db(), {
      kind: "NO_RIDER", side: "ORDER", orderId, partyId: orderId, partyName: names,
      detail: noRiderText({ asked: offeredTo.length, declined: saidNo.length, rounds: Math.max(1, reoffers), since, now, why }),
    }, now);
  }

  if (!opts.target && scored.length > 0) {
    const shadow = { orderId, at: now, enabled: settings.rankingEnabled, wave: out.state.wave, ranked: scored, offeredTo: out.newly };
    await runAfter("dispatch shadow", () => db().collection("dispatchShadow").doc(orderId).set(shadow));
  }
  // Asking the same rider again is not a new offer: it must not lower their acceptance rate.
  if (out.firstAsked.length) await recordPartnerEvent(out.firstAsked, "offered");
  if (out.firstAsked.length) await logOrderEvent(orderId, "assignment_requested", "System");
  if (out.newly.length) {
    const [rates, payout] = await Promise.all([readRates(), readPayoutRule(now)]);
    await Promise.all(out.newly.map((id) => notifyRiderOffer(id, offerView(out.order, store, rates, byId.get(id) ?? null, orderId, now, payout))));
  }
  return { changed: true, wave: out.state.wave, offered: out.newly.length, exhausted: out.exhausted };
}

let lastLazy = 0;
/** Advances every ready order whose wave is due. Called on rider polls; throttled to once every 5 s per server instance. Never throws. */
export async function lazyAdvance(now = Date.now(), force = false): Promise<void> {
  if (!force && now - lastLazy < 5000) return;
  lastLazy = now;
  try {
    const snap = await orders().where("status", "in", [...DISPATCHABLE_STATUSES]).limit(50).get();
    const due = snap.docs.filter((d) => !str(d.get("deliveryPartnerId")) && rideHeldUntil(d.data() as Doc, now) === null && needsEvaluation(riderStateOf(d.data() as Doc), now)).slice(0, 10);
    if (due.length === 0) return;
    const riders = await loadOnlineRiders();
    for (const d of due) await runDispatch(d.id, { riders }, now).catch(() => NOOP);
  } catch (err) {
    console.error("[dispatch] lazy advance failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

/** Moves on every order that waits for a rider. False when none does. Never throws. */
export async function ridersStillNeeded(now = Date.now()): Promise<boolean> {
  try {
    const snap = await orders().where("status", "in", [...DISPATCHABLE_STATUSES]).limit(50).get();
    if (snap.docs.every((d) => str(d.get("deliveryPartnerId")) || rideHeldUntil(d.data() as Doc, now) !== null)) return false;
    await lazyAdvance(now, true);
    return true;
  } catch (err) {
    console.error("[dispatch] waiting check failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return false;
  }
}

const askChecks = new Map<string, number>();
/** One look at one order, while its customer watches "Finding a rider" (at most every 15 s per server instance). */
export async function askRidersAgain(orderId: string, now = Date.now()): Promise<void> {
  if (ringCheckDue(askChecks, orderId, now)) await runDispatch(orderId, {}, now);
}

/** After the store packed the order: moves the offer on from one group of riders to the next, and round again, for a few
 *  minutes. The 15-minute schedule and every rider or customer screen carry on after that. */
const keepAskingRiders = (orderId: string): Promise<number> =>
  askInRounds(async () => {
    const [snap, ov] = await db().getAll(orders().doc(orderId), overlays().doc(orderId));
    if (!snap.exists || !mayAskRiders(snap.data() as Doc, ov.exists ? (ov.data() as Doc) : null, Date.now())) return false;
    await runDispatch(orderId);
    return true;
  });

/** Called when an order becomes PACKED (a rider is sought at once) and again when it is marked ready. Never throws. */
export async function dispatchReadyOrder(orderId: string): Promise<void> {
  try {
    await runDispatch(orderId);
    deferAfterResponse(() => keepAskingRiders(orderId));
    // A rider who already holds this order is told it is ready (nobody holds it: nothing is sent).
    await notifyRiderOfOrder(orderId, "ready");
  } catch (err) {
    console.error("[dispatch] ready dispatch failed", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

// ---- rider reads and actions
/** The offers addressed to this rider right now, in the rider-safe view. */
export async function listOffers(partner: RiderPartner, now = Date.now()): Promise<OfferView[]> {
  await lazyAdvance(now);
  const [snap, mine] = await Promise.all([orders().where("status", "in", [...DISPATCHABLE_STATUSES]).limit(50).get(), partners().doc(partner.id).get()]);
  const me = mine.exists ? (mine.data() as Doc) : null;
  if (!me || me.active !== true || me.online !== true) return [];
  const mine1 = snap.docs.filter((d) => offerStatus(d.data() as Doc, null, partner.id, now).ok);
  if (mine1.length === 0) return [];
  const overlaySnaps = await db().getAll(...mine1.map((d) => overlays().doc(d.id)));
  const live = mine1.filter((d, i) => offerStatus(d.data() as Doc, overlaySnaps[i].exists ? (overlaySnaps[i].data() as Doc) : null, partner.id, now).ok);
  const [rates, payout] = await Promise.all([readRates(), readPayoutRule(now)]);
  const rider = recOf(partner.id, me, true, 0);
  const vendorUids = [...new Set(live.map((d) => str(d.get("vendorUid"))).filter(Boolean))];
  const storeSnaps = vendorUids.length ? await db().getAll(...vendorUids.map((u) => db().collection("vendorApplications").doc(`VAPP-${u}`))) : [];
  const stores = new Map(vendorUids.map((u, i) => [u, storeSnaps[i]?.exists ? (storeSnaps[i].data() as Doc) : null]));
  return live
    .map((d) => offerView(d.data() as Doc, stores.get(str(d.get("vendorUid"))) ?? null, rates, rider, d.id, now, payout))
    .sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9) || a.secondsLeft - b.secondsLeft);
}

function refuse(reason: "NOT_OFFERED" | "TAKEN" | "EXPIRED" | "UNAVAILABLE"): never {
  if (reason === "NOT_OFFERED") throw new RiderError("NOT_FOUND", 404, NOT_FOUND_MESSAGE);
  if (reason === "TAKEN") throw new RiderError("OFFER_TAKEN", 409, "This delivery was already taken by another rider.");
  if (reason === "EXPIRED") throw new RiderError("OFFER_EXPIRED", 409, "This offer has expired.");
  throw new RiderError("INVALID_STATE", 409, "This delivery is no longer available.");
}

async function openOrdersTx(tx: Transaction, partnerId: string): Promise<Doc[]> {
  const snaps = await Promise.all(OPEN_STATUSES.map((s) => tx.get(orders().where("deliveryPartnerId", "==", partnerId).where("status", "==", s).limit(20))));
  return snaps.flatMap((s) => s.docs.map((d) => d.data() as Doc));
}

/** First accept wins: one transaction checks the offer is still open and gives the order to this rider. */
export async function acceptOffer(partner: RiderPartner, orderIdIn: unknown, now = Date.now()) {
  const orderId = typeof orderIdIn === "string" && ORDER_ID_RE.test(orderIdIn) ? orderIdIn : refuse("NOT_OFFERED");
  const settings = await readDispatchSettings(now);
  // Cash in hand is read before the transaction (it is a large read); it only matters for COD orders.
  const cash = await cashBalanceOf(partner.id, now);
  const [payout, rates] = await Promise.all([readPayoutRule(now), readRates()]);
  const accepted = await db().runTransaction(async (tx) => {
    const [o, ov, p, review] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId), partners().doc(partner.id), db().collection("admin_riders").doc(applicationIdFor(partner.id)));
    if (!o.exists) return refuse("NOT_OFFERED");
    const order = o.data() as Doc;
    // A repeat of an accept that already worked (a retry after a slow answer) is a success and changes nothing.
    if (alreadyAcceptedBy(order, partner.id)) return { orderId, accepted: true, alreadyYours: true };
    const v = offerStatus(order, ov.exists ? (ov.data() as Doc) : null, partner.id, now);
    if (!v.ok) return refuse(v.reason);
    const vendorUid = str(order.vendorUid);
    const storeSnap = vendorUid ? await tx.get(db().collection("vendorApplications").doc(`VAPP-${vendorUid}`)) : null;
    const me = (p.data() ?? {}) as Doc;
    const r = (review.exists ? review.data() : {}) as Doc;
    const approved = str(me.source) !== "rider-signup" || (str(r.applicationStatus).toUpperCase() === "APPROVED" && str(r.operationalStatus).toUpperCase() !== "SUSPENDED");
    if (!p.exists || me.active !== true || !approved) throw new RiderError("SUSPENDED", 403, "Your account is not active. Contact GlowVai support.");
    if (me.online !== true) throw new RiderError("PARTNER_OFF_DUTY", 409, "Go online to take deliveries.");
    const held = await openOrdersTx(tx, partner.id);
    const rules = await readDeliveryRules(db(), now);
    if (rules.groupingEnabled && held.length > 0 && !canJoinTrip(order, held, coordsOf(storeSnap?.exists ? (storeSnap.data() as Doc) : null), rules, now)) {
      throw new RiderError("TOO_MANY_OPEN", 409, "Finish your delivery first: this order is not on the same way.");
    }
    if (held.length >= settings.maxOpenDeliveries) throw new RiderError("TOO_MANY_OPEN", 409, `Finish a delivery first: you can carry ${settings.maxOpenDeliveries} at a time.`);
    if (paymentView(order).method === "COD" && cash !== null && cash >= settings.cashLimit) {
      throw new RiderError("CASH_LIMIT", 409, "Hand in the cash you are holding before taking more cash-on-delivery orders.");
    }
    const events = [...arr(order.events), { at: now, actor: "Delivery partner", event: `Delivery partner ${str(me.name)} accepted the delivery offer`.replace("  ", " ") }];
    // The earning is fixed here, once: a later rate change never alters an accepted order.
    const earn = resolveEarning(payout, rates, tripKmOf(order, storeSnap?.exists ? (storeSnap.data() as Doc) : null));
    tx.update(o.ref, {
      "dispatch.rider.riderEarning": earn.amount,
      "dispatch.rider.earningConfigured": earn.configured,
      deliveryPartnerId: partner.id,
      deliveryPartnerName: str(me.name),
      assignedAt: now,
      riderAcceptedAt: now,
      updatedAt: now,
      events,
      "dispatch.rider.acceptedBy": partner.id,
      "dispatch.rider.acceptedAt": now,
    });
    tx.update(p.ref, { lastAssignedAt: now });
    tx.set(db().collection("riderAudit").doc(), { at: now, actor: "rider", orderId, partnerId: partner.id, action: "OFFER_ACCEPTED", wave: riderStateOf(order).wave });
    return { orderId, accepted: true };
  });
  deferAfterResponse(() => closeIncidents(db(), orderId));
  if (!(accepted as { alreadyYours?: boolean }).alreadyYours) await recordPartnerEvent([partner.id], "accepted"); // a repeat is not counted twice
  return accepted;
}

/** The rider passes on an offer. Other riders are asked at once; if none takes it, it comes back to this rider after a short rest
 *  (restDeclines), and then they cannot decline it a second time. */
export async function declineOffer(partner: RiderPartner, orderIdIn: unknown, reasonIn: unknown, noteIn?: unknown, now = Date.now()) {
  const orderId = typeof orderIdIn === "string" && ORDER_ID_RE.test(orderIdIn) ? orderIdIn : refuse("NOT_OFFERED");
  const reason = typeof reasonIn === "string" && (DECLINE_REASONS as readonly string[]).includes(reasonIn) ? reasonIn : "OTHER";
  const why = readReason(RIDER_PASS_REASONS, reason, noteIn);
  let counted = false;
  await db().runTransaction(async (tx) => {
    const [o, ov] = await tx.getAll(orders().doc(orderId), overlays().doc(orderId));
    if (!o.exists) return refuse("NOT_OFFERED");
    const order = o.data() as Doc;
    const v = offerStatus(order, ov.exists ? (ov.data() as Doc) : null, partner.id, now);
    if (!v.ok && v.reason !== "EXPIRED") return refuse(v.reason);
    const s = riderStateOf(order);
    if (!canDecline(s, partner.id)) throw new RiderError("DECLINE_USED", 409, "You already declined this order once and no other rider took it. Please accept it.");
    counted = !s.declinedBy.includes(partner.id);
    if (counted) tx.update(o.ref, { "dispatch.rider.declinedBy": [...s.declinedBy, partner.id], "dispatch.rider.declinedAt": now, "dispatch.rider.refusedBy": [...(s.refusedBy ?? []), partner.id], events: [...arr(order.events), { at: now, actor: "Delivery partner", event: `${partner.name || "A delivery partner"} passed on the offer: ${why?.text ?? "no reason given"}`, internal: true }] });
    tx.set(db().collection("riderAudit").doc(), { at: now, actor: "rider", orderId, partnerId: partner.id, action: "OFFER_DECLINED", reason, note: why?.note ?? "" });
  });
  if (counted) {
    await recordPartnerEvent([partner.id], "declined");
    deferAfterResponse(() => noteDecline(db(), { side: "RIDER", partyId: partner.id, partyName: partner.name ?? "" }, orderId, reason));
  }
  await lazyAdvance(now, true); // everyone declined: move on straight away
  deferAfterResponse(() => keepAskingRiders(orderId)); // and keep asking, also when no app is open
  return { orderId, declined: true };
}

// ---- heartbeat and push tokens
/** The rider app's regular "I am here" (and optional position): keeps the rider eligible and lets offers rank nearest first. */
export async function heartbeat(partner: RiderPartner, lat: unknown, lng: unknown, now = Date.now()) {
  const patch: Doc = { lastSeenAt: now };
  if (lat !== undefined || lng !== undefined) {
    if (typeof lat !== "number" || typeof lng !== "number" || !validCoords(lat, lng)) throw new RiderError("INVALID_INPUT", 400, "The location is not valid.");
    Object.assign(patch, { lastLat: roundCoord(lat), lastLng: roundCoord(lng), lastLocAt: now });
  }
  const ref = partners().doc(partner.id);
  const snap = await ref.get();
  if (!snap.exists || snap.get("active") !== true) throw new RiderError("SUSPENDED", 403, "Your account is not active. Contact GlowVai support.");
  await ref.update(patch);
  return { online: snap.get("online") === true, everySeconds: 60 };
}

/** Registers or refreshes a device, or removes it. At most RIDER_PUSH_TOKEN_MAX devices: the oldest refreshed one is dropped. */
export async function registerPushToken(partner: RiderPartner, body: unknown, now = Date.now()) {
  const parsed = parseVendorPushToken(body);
  if (!parsed.ok) throw new RiderError("INVALID_INPUT", 400, parsed.error);
  const { token, platform, tokenType } = parsed.value;
  const col = partners().doc(partner.id).collection("pushTokens");
  const id = tokenHash(token);
  let devices = 0;
  await db().runTransaction(async (tx) => {
    const all = await tx.get(col.limit(RIDER_PUSH_TOKEN_MAX + 5));
    const plan = planTokenSave(all.docs.map((d) => ({ id: d.id, updatedAt: num(d.get("updatedAt")) })), id, RIDER_PUSH_TOKEN_MAX);
    const mine = all.docs.find((d) => d.id === id);
    for (const e of plan.evict) tx.delete(col.doc(e));
    tx.set(col.doc(id), { token, platform, tokenType, updatedAt: now, createdAt: mine ? num(mine.get("createdAt")) || now : now }, { merge: true });
    devices = all.size - plan.evict.length + (plan.alreadyRegistered ? 0 : 1);
  });
  await claimPushToken(db(), id, col.doc(id));
  return { registered: true, devices };
}

export async function removePushToken(partner: RiderPartner, body: unknown) {
  const token = body && typeof body === "object" ? (body as Doc).token : undefined;
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) throw new RiderError("INVALID_INPUT", 400, "The device token is not valid.");
  await partners().doc(partner.id).collection("pushTokens").doc(tokenHash(token)).delete();
  return { removed: true };
}

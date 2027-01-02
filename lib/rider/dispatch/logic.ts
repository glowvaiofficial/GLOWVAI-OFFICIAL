// Automatic dispatch: who may be offered a ready order, in what order, and how the offer waves progress. Pure functions only
// (no Firestore), so the rules can be tested. The wired version is ./service.ts.
//
// State lives on the order at `dispatch.rider` (the vendor offer pool already uses dispatch.declinedBy for store ids, so the rider
// state is nested to keep the two apart):
//   { wave, waveStartedAt, waveEndsAt, offeredTo[], declinedBy[], exhausted, exhaustedAt?, targetPartnerId?, targetUntil? }
import { resolveEarning, NO_PAYOUT, type PayoutRule } from "../payout";
import { istClock } from "../../shop/slots";
import { rideHeldUntil } from "../../vendor/offerWindow";
import { coordsOf, dropCoords, etaMinutes, haversineKm, isCancelled, itemsCount, paymentView, type Doc, type Rates } from "../rules";

export const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** A rider who set themselves Online is offered orders for this long after the last availability, heartbeat or sign-in
 *  write, even with the app closed: the offer push reaches them. Longer than a shift, so "Online" alone decides. */
export const RIDER_FRESHNESS_MS = 12 * 60 * 60_000;
/** A heartbeat position older than this is not used for ranking. */
export const LOCATION_FRESH_MS = 10 * 60_000;
/** An accept just after the wave closed (a slow network) is still honoured. */
export const ACCEPT_GRACE_MS = 5_000;
/** A fully offered order nobody took is looked at again this often, in case a rider came online. */
export const EXHAUSTED_RETRY_MS = 15_000;
/** Everyone was asked and nobody took it: they are all asked again, this many times quickly, then every SLOW_REOFFER_MS until one
 *  accepts (owner decision, 25 Dec 2026). A rider may simply have missed the window. */
export const FAST_REOFFERS = 5;
export const SLOW_REOFFER_MS = 2 * 60_000;
/** A rider who declined is asked again after this long, once every other rider has been asked and nobody took it. With no other
 *  rider that is about a minute (owner decision, 25 Dec 2026). They can decline an order once; after that they may only let it pass. */
export const DECLINE_REST_MS = 60_000;
/** After the quick rounds nobody is woken between 11 pm and 9 am IST; the rounds go on in the morning. */
const QUIET_FROM_HOUR = 23;
const QUIET_UNTIL_HOUR = 9;
export const isQuietHour = (now: number): boolean => {
  const { hour } = istClock(now);
  return hour >= QUIET_FROM_HOUR || hour < QUIET_UNTIL_HOUR;
};
export const TARGET_SECONDS_MAX = 600;
/** Rate limits of the rider routes (per minute). Kept here so a test can pin them. */
export const DISPATCH_LIMITS = {
  offers: { ip: 600, partner: 60 },
  offerAction: { ip: 60, partner: 20 },
  pushToken: { ip: 20, partner: 6 },
  heartbeat: { ip: 600, partner: 12 },
} as const;
export const RIDER_PUSH_TOKEN_MAX = 3;

export interface DispatchSettings {
  /** Riders in the first and the second wave; the third wave is every eligible rider left. */
  waveSizes: [number, number];
  waveSeconds: number;
  /** Open deliveries (ready, packed or out) a rider may carry at once. One order per ride (owner decision, 2 Jan 2027). */
  maxOpenDeliveries: number;
  /** A rider holding this much undeposited COD cash or more is offered prepaid orders only. */
  cashLimit: number;
  /** Phase 5: offer waves use the delivery-partner score (best first). Off by default; the score is recorded either way. */
  rankingEnabled: boolean;
}

export const DEFAULT_DISPATCH_SETTINGS: DispatchSettings = { waveSizes: [20, 50], waveSeconds: 45, maxOpenDeliveries: 1, cashLimit: 5000, rankingEnabled: false };

const within = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : fallback;
};

/** Settings from the admin-editable document, with safe defaults for anything missing or out of range. */
export function cleanDispatchSettings(doc: Doc | null | undefined): DispatchSettings {
  const d = DEFAULT_DISPATCH_SETTINGS;
  const x = doc ?? {};
  return {
    waveSizes: [within(x.wave1Size, 1, 20, d.waveSizes[0]), within(x.wave2Size, 1, 50, d.waveSizes[1])],
    waveSeconds: within(x.waveSeconds, 15, 300, d.waveSeconds),
    maxOpenDeliveries: within(x.maxOpenDeliveries, 1, 10, d.maxOpenDeliveries),
    cashLimit: within(x.cashLimit, 100, 1_000_000, d.cashLimit),
    rankingEnabled: x.rankingEnabled === true,
  };
}

export interface RiderState {
  wave: number;
  waveStartedAt: number;
  waveEndsAt: number;
  offeredTo: string[];
  declinedBy: string[];
  /** Every rider who used their one decline for this order. Unlike declinedBy it is never emptied by a rest. */
  refusedBy?: string[];
  /** When a rider last declined. */
  declinedAt?: number;
  exhausted: boolean;
  exhaustedAt?: number;
  /** How many times an exhausted order was offered again to riders who let an earlier offer run out. */
  reoffers?: number;
  targetPartnerId?: string;
  targetUntil?: number;
}

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function riderStateOf(order: Doc): RiderState {
  const r = (((order.dispatch ?? {}) as Doc).rider ?? {}) as Doc;
  const s: RiderState = {
    wave: Math.max(0, Math.floor(num(r.wave))),
    waveStartedAt: num(r.waveStartedAt),
    waveEndsAt: num(r.waveEndsAt),
    offeredTo: ids(r.offeredTo),
    declinedBy: ids(r.declinedBy),
    exhausted: r.exhausted === true,
  };
  if (ids(r.refusedBy).length) s.refusedBy = ids(r.refusedBy);
  if (num(r.declinedAt)) s.declinedAt = num(r.declinedAt);
  if (num(r.exhaustedAt)) s.exhaustedAt = num(r.exhaustedAt);
  if (num(r.reoffers)) s.reoffers = Math.floor(num(r.reoffers));
  if (str(r.targetPartnerId)) s.targetPartnerId = str(r.targetPartnerId);
  if (num(r.targetUntil)) s.targetUntil = num(r.targetUntil);
  return s;
}

export const EMPTY_STATE: RiderState = { wave: 0, waveStartedAt: 0, waveEndsAt: 0, offeredTo: [], declinedBy: [], exhausted: false };

/** A rider as the dispatcher sees them: the partner document plus the counts the checks need. */
export interface RiderRec {
  id: string;
  name: string;
  active: boolean;
  source: string;
  /** Portal riders: the application is approved and the rider is not suspended (admin_riders). Other riders: true. */
  approved: boolean;
  online: boolean;
  lastSeenAt: number | null;
  servicePincodes: string[];
  lat: number | null;
  lng: number | null;
  locAt: number | null;
  /** When the rider last became free: the last assignment, else when they went online. Oldest is offered first. */
  idleSince: number;
  /** When the rider last went online. */
  onlineSince?: number;
  openCount: number;
  /** The orders behind openCount, for grouping. */
  held?: Doc[];
  /** An order is waiting that this rider has let pass again and again: on duty, but not answering. */
  silent?: boolean;
  /** Undeposited COD cash; null when it could not be computed (the cash rule is then skipped). */
  cashBalance: number | null;
}

export type RiderBlock = "INACTIVE" | "NOT_APPROVED" | "OFFLINE" | "STALE" | "PINCODE" | "BUSY" | "CASH_LIMIT" | "DECLINED";

export interface OrderCtx {
  dropPincode: string;
  storePincode: string;
  cod: boolean;
}

/** Why `rider` may not be offered this order, or null when they may. `ignoreFreshness` is for accept: the request shows presence. */
export function riderBlock(rider: RiderRec, ctx: OrderCtx, s: DispatchSettings, declinedBy: string[], now: number, opts: { ignoreFreshness?: boolean } = {}): RiderBlock | null {
  if (!rider.active) return "INACTIVE";
  if (!rider.approved) return "NOT_APPROVED";
  if (!rider.online) return "OFFLINE";
  if (!opts.ignoreFreshness && (rider.lastSeenAt === null || now - rider.lastSeenAt > RIDER_FRESHNESS_MS)) return "STALE";
  const pins = rider.servicePincodes;
  // A portal rider must have named the areas they cover; a rider the team added earlier with no list is not limited.
  const covers = pins.length === 0 ? rider.source !== "rider-signup" : pins.includes(ctx.dropPincode) || pins.includes(ctx.storePincode);
  if (!covers) return "PINCODE";
  if (declinedBy.includes(rider.id)) return "DECLINED";
  if (rider.openCount >= s.maxOpenDeliveries) return "BUSY";
  if (ctx.cod && rider.cashBalance !== null && rider.cashBalance >= s.cashLimit) return "CASH_LIMIT";
  return null;
}

type Pt = { lat: number; lng: number };

export function riderPoint(r: RiderRec, now: number): Pt | null {
  if (r.lat === null || r.lng === null || r.locAt === null || now - r.locAt > LOCATION_FRESH_MS) return null;
  return { lat: r.lat, lng: r.lng };
}

/** Distance in km from the rider's last position to the store, or null when either is unknown. */
export function distanceToStore(r: RiderRec, store: Pt | null, now: number): number | null {
  const p = riderPoint(r, now);
  return p && store ? Math.round(haversineKm(p, store) * 10) / 10 : null;
}

/** Nearest first when the position and the store are known; riders without a position follow, longest idle first. */
export function rankRiders(riders: RiderRec[], store: Pt | null, now: number): RiderRec[] {
  return riders
    .map((r) => ({ r, km: distanceToStore(r, store, now) }))
    .sort((a, b) => {
      if (a.km !== null && b.km !== null) return a.km - b.km || a.r.idleSince - b.r.idleSince || a.r.id.localeCompare(b.r.id);
      if (a.km !== null) return -1;
      if (b.km !== null) return 1;
      return a.r.idleSince - b.r.idleSince || a.r.id.localeCompare(b.r.id);
    })
    .map((x) => x.r);
}

export const targetActive = (s: RiderState, now: number) => Boolean(s.targetPartnerId) && (s.targetUntil ?? 0) > now;

const allDeclined = (s: RiderState) => s.offeredTo.length > 0 && s.offeredTo.every((id) => s.declinedBy.includes(id));

/** Whether the dispatcher should look at this order now (a lazy check on every poll, no cron). */
export function needsEvaluation(s: RiderState, now: number): boolean {
  if (targetActive(s, now)) return false;
  if (s.exhausted) {
    const waited = now - (s.exhaustedAt ?? 0);
    return (s.reoffers ?? 0) < FAST_REOFFERS ? waited >= EXHAUSTED_RETRY_MS : waited >= SLOW_REOFFER_MS && !isQuietHour(now);
  }
  if (s.wave === 0) return true;
  return now >= s.waveEndsAt || allDeclined(s);
}

/** Riders who let a waiting order pass in all the quick rounds. Still asked every time; only the 30-minute promise leaves them out. */
export const silentRiders = (s: RiderState): string[] => ((s.reoffers ?? 0) >= FAST_REOFFERS ? s.offeredTo : []);

/** Everyone was asked and the last "no" is old enough: those who declined may be asked again. */
export function restDeclines(s: RiderState, now: number): RiderState {
  if (!s.exhausted || s.declinedBy.length === 0 || now - (s.declinedAt ?? s.waveEndsAt) < DECLINE_REST_MS) return s;
  return { ...s, declinedBy: [] };
}

/** Whether this rider may still decline: one time for each order. */
export const canDecline = (s: RiderState, partnerId: string): boolean => !(s.refusedBy ?? []).includes(partnerId);

export interface Advance {
  state: RiderState;
  /** Riders added to the offer by this step (the ones to push to). */
  newlyOffered: string[];
  /** The order just became exhausted for the first time: write the admin note. */
  newlyExhausted: boolean;
}

/**
 * Moves the offer on. `ranked` is every eligible rider, best first. Wave 1 is the top `waveSizes[0]`, wave 2 the next
 * `waveSizes[1]`, wave 3 everyone left. A wave with nobody new is skipped at once. Nobody left: exhausted. An exhausted
 * order that is looked at again offers only to riders not asked yet (as the last wave).
 */
export function advance(s: RiderState, ranked: string[], settings: DispatchSettings, now: number): Advance {
  const fromWave = s.exhausted ? 2 : s.wave;
  const fresh = ranked.filter((id) => !s.offeredTo.includes(id) && !s.declinedBy.includes(id));
  // Nobody new: riders who were asked but did not decline may have missed the window, so ask them again.
  if (s.exhausted && fresh.length === 0) {
    const again = ranked.filter((id) => !s.declinedBy.includes(id));
    if (again.length > 0) {
      const state: RiderState = { ...s, wave: 3, waveStartedAt: now, waveEndsAt: now + settings.waveSeconds * 1000, offeredTo: [...new Set([...s.offeredTo, ...again])], exhausted: false, reoffers: (s.reoffers ?? 0) + 1 };
      delete state.exhaustedAt;
      return { state, newlyOffered: again, newlyExhausted: false };
    }
  }
  const sizes = [settings.waveSizes[0], settings.waveSizes[1], Infinity];
  for (let n = fromWave + 1; n <= 3; n++) {
    const chosen = fresh.slice(0, sizes[n - 1]);
    if (chosen.length === 0) continue;
    const state: RiderState = { ...s, wave: n, waveStartedAt: now, waveEndsAt: now + settings.waveSeconds * 1000, offeredTo: [...s.offeredTo, ...chosen], exhausted: false };
    delete state.exhaustedAt;
    return { state, newlyOffered: chosen, newlyExhausted: false };
  }
  if (s.exhausted) return { state: { ...s, exhaustedAt: now }, newlyOffered: [], newlyExhausted: false };
  return { state: { ...s, wave: 3, exhausted: true, exhaustedAt: now }, newlyOffered: [], newlyExhausted: true };
}

/** What a dispatch run writes: the state as a plain object (no undefined keys, Firestore refuses them). */
export function stateDoc(s: RiderState): Doc {
  const out: Doc = { wave: s.wave, waveStartedAt: s.waveStartedAt, waveEndsAt: s.waveEndsAt, offeredTo: s.offeredTo, declinedBy: s.declinedBy, exhausted: s.exhausted };
  if (s.refusedBy?.length) out.refusedBy = s.refusedBy;
  if (s.declinedAt) out.declinedAt = s.declinedAt;
  if (s.exhaustedAt) out.exhaustedAt = s.exhaustedAt;
  if (s.reoffers) out.reoffers = s.reoffers;
  if (s.targetPartnerId) out.targetPartnerId = s.targetPartnerId;
  if (s.targetUntil) out.targetUntil = s.targetUntil;
  return out;
}

/** Statuses in which an order is looked at for a rider: a rider is sought as soon as the store has packed it, so one is
 *  already on the way when the store marks it ready. The pickup itself still needs the ready code. */
export const DISPATCHABLE_STATUSES = ["PACKED", "READY_FOR_PICKUP"] as const;
const dispatchable = (status: unknown) => (DISPATCHABLE_STATUSES as readonly string[]).includes(str(status));

/** As isReadyUnassigned, for the automatic offers: a night order waits for the morning (staff may still send a rider). */
export const mayAskRiders = (order: Doc, overlay: Doc | null | undefined, now: number): boolean => isReadyUnassigned(order, overlay) && rideHeldUntil(order, now) === null;

export function isReadyUnassigned(order: Doc, overlay: Doc | null | undefined): boolean {
  return dispatchable(order.status) && !str(order.deliveryPartnerId) && !isCancelled(order, overlay);
}

export type OfferRefusal = "NOT_OFFERED" | "TAKEN" | "EXPIRED" | "UNAVAILABLE";

/**
 * May `partnerId` act on this order's offer right now? NOT_OFFERED: it was not addressed to this rider (answered as not found,
 * so nothing about the order leaks). TAKEN: someone else has it (only said to a rider it was offered to). EXPIRED: the wave and
 * the grace are over. UNAVAILABLE: cancelled or no longer waiting at the store.
 */
/** True when this very partner already holds the order: a repeated accept (a retry after a slow or lost answer) is then a success, not "taken". */
export const alreadyAcceptedBy = (order: Doc, partnerId: string): boolean => str(order.deliveryPartnerId) !== "" && str(order.deliveryPartnerId) === partnerId;

export function offerStatus(order: Doc, overlay: Doc | null | undefined, partnerId: string, now: number): { ok: true } | { ok: false; reason: OfferRefusal } {
  const s = riderStateOf(order);
  const target = targetActive(s, now);
  const mine = target ? s.targetPartnerId === partnerId : s.offeredTo.includes(partnerId);
  const wasOffered = mine || s.offeredTo.includes(partnerId) || s.targetPartnerId === partnerId;
  if (!wasOffered || s.declinedBy.includes(partnerId)) return { ok: false, reason: "NOT_OFFERED" };
  if (str(order.deliveryPartnerId)) return { ok: false, reason: "TAKEN" };
  if (isCancelled(order, overlay) || !dispatchable(order.status)) return { ok: false, reason: "UNAVAILABLE" };
  if (!mine) return { ok: false, reason: "EXPIRED" };
  const until = target ? (s.targetUntil ?? 0) : s.waveEndsAt;
  if (s.exhausted || now > until + ACCEPT_GRACE_MS) return { ok: false, reason: "EXPIRED" };
  return { ok: true };
}

export const secondsLeft = (order: Doc, now: number): number => {
  const s = riderStateOf(order);
  const until = targetActive(s, now) ? (s.targetUntil ?? 0) : s.waveEndsAt;
  return Math.max(0, Math.ceil((until - now) / 1000));
};

export interface OfferView {
  orderId: string;
  pickup: { storeName: string; area: string; pincode: string };
  drop: { area: string; pincode: string };
  /** Rider to store, km (null when the rider's position or the store's is unknown). */
  distanceKm: number | null;
  /** Store to drop, km. */
  tripKm: number | null;
  etaMin: number | null;
  payment: { method: "COD" | "ONLINE"; amountToCollect: number | null };
  itemsCount: number;
  /** Whole rupees this trip pays; 0 when no payout rule is set (see earningConfigured). */
  earning: number;
  earningConfigured: boolean;
  secondsLeft: number;
  expiresAt: number;
  targeted: boolean;
  /** False when this rider already declined this order once: the app then hides Decline. */
  canDecline: boolean;
}

/**
 * The only shape a rider sees before accepting. Allow-list: store name and area, the drop's area and pincode, money and counts.
 * Never the customer's name, phone, email, street address, landmark or coordinates.
 */
export function offerView(order: Doc, store: Doc | null, rates: Rates, rider: RiderRec | null, orderId: string, now: number, payout: PayoutRule = NO_PAYOUT): OfferView {
  const a = (order.shippingAddress ?? {}) as Doc;
  const pay = paymentView(order);
  const sp = coordsOf(store);
  const dp = dropCoords(order);
  const tripKm = sp && dp ? Math.round(haversineKm(sp, dp) * 10) / 10 : null;
  const left = secondsLeft(order, now);
  const earn = resolveEarning(payout, rates, tripKm);
  return {
    orderId,
    pickup: { storeName: str(store?.storeName) || "Store", area: str(store?.city) || str(store?.area), pincode: str(store?.pincode) },
    drop: { area: str(a.area) || str(a.city), pincode: str(a.pincode) },
    distanceKm: rider ? distanceToStore(rider, sp, now) : null,
    tripKm,
    etaMin: tripKm !== null ? etaMinutes(tripKm) : null,
    payment: { method: pay.method, amountToCollect: pay.amountToCollect },
    itemsCount: itemsCount(order),
    earning: earn.amount,
    earningConfigured: earn.configured,
    secondsLeft: left,
    expiresAt: now + left * 1000,
    targeted: targetActive(riderStateOf(order), now),
    canDecline: !rider || canDecline(riderStateOf(order), rider.id),
  };
}

/** The push text: no customer details, only money and distance. "New delivery nearby · Rs 450 COD · 1.2 km". */
export function pushText(v: Pick<OfferView, "payment" | "distanceKm">): string {
  const money = v.payment.method !== "COD" ? "Prepaid" : v.payment.amountToCollect !== null ? `Rs ${Math.round(v.payment.amountToCollect)} COD` : "COD";
  const parts = ["New delivery nearby", money];
  if (v.distanceKm !== null) parts.push(`${v.distanceKm} km`);
  return parts.join(" · ");
}

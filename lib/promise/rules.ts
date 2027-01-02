// The live delivery promise (owner decision, 2 Jan 2027): ordering is always open, and the customer is told an honest time.
// INSTANT only while a store is on AND a rider is free; a store on a break or busy riders mean LATER_TODAY; everything else is
// the next morning. Pure: ./store.ts reads the stores and riders, ./sweep.ts keeps the promise of a placed order true.
import { DELIVERY_ETA_MINUTES } from "../shop/delivery";
import { isShopOpen, istClock, offerTimesAt, istInstant, SHOP_HOURS } from "../shop/slots";

type Doc = Record<string, unknown>;
const MIN = 60_000;

/** Only an app that shows the promise sends this; every other client keeps the rules it was built for. */
export const PROMISE_HEADER = "x-glowvai-promise";
export const clientShowsPromise = (headers: { get(name: string): string | null }): boolean => headers.get(PROMISE_HEADER) === "1";

export type PromiseMode = "INSTANT" | "LATER_TODAY" | "NEXT_MORNING";
export interface PromiseTime { mode: PromiseMode; etaAt: number | null }
export interface DeliveryPromise extends PromiseTime {
  /** "25 to 35 min", and how the road time was found. Only when the customer's place is known. */
  range?: { fromMinutes: number; toMinutes: number };
  travel?: "ROAD" | "ESTIMATE";
  reason?: "FAR" | "BUSY";
  etaMinutes: number | null;
  headline: string;
  notice: { title: string; body: string } | null;
}

export interface StoreNow {
  online: boolean;
  /** When a store that is off is expected back today. Null: closed for the day. */
  backAt: number | null;
}
export interface RiderNow {
  /** Deliveries the rider still has to finish; 0 is free. */
  open: number;
  /** Where the rider is, when known. Never sent to anybody. */
  at?: { lat: number; lng: number };
}
export interface Trip { minutes: number; baseMinutes: number; km: number; travel: "ROAD" | "ESTIMATE" }

export const FAR_APOLOGY = "You're on the outskirts of the city, and we're a small team just starting out, so delivery will take a little longer. Sorry for that. Your next order gets a free gift from us.";
export const BUSY_LINE = "Our riders are busy right now, so delivery will take a little longer.";

/** A store this late from its break gets a new time; later than GIVE_UP it counts as closed for the day. */
export const LATE_AFTER_MS = 15 * MIN;
export const GIVE_UP_MS = 60 * MIN;
/** With no rider at all, "later today" is only said while there is an evening left to find one. */
const LAST_HOPE_MINUTE = 20 * 60;

const minuteOf = (now: number): number => {
  const c = istClock(now);
  return c.hour * 60 + c.minute;
};
/** Today's closing time, 9:30 pm. */
export const closingAt = (now: number): number => istInstant(now, 0, 0) + SHOP_HOURS.closeMinute * MIN;
/**
 * After closing a switch counts only when it was turned on since 9:30 pm: that person chose to stay. One left on from the day
 * (or from last week) is somebody asleep, and 30 minutes would be a lie. By day the switch alone decides.
 */
export function choseToStay(onSince: number, now: number, lastMinute: number = SHOP_HOURS.closeMinute): boolean {
  const minute = minuteOf(now);
  if (minute >= SHOP_HOURS.openMinute && minute < lastMinute) return true;
  const today = istInstant(now, 0, 0) + lastMinute * MIN;
  const closed = minute < SHOP_HOURS.openMinute ? today - 86_400_000 : today;
  return onSince >= closed;
}
/** The coming 9 am, never now: an order that waits for the morning. */
export const nextMorningAt = (now: number): number => istInstant(now, minuteOf(now) < SHOP_HOURS.openMinute ? 0 : 1, 0) + SHOP_HOURS.openMinute * MIN;

/** "about 45 minutes", "about 1 hour", "about 1 hour 30 minutes": rounded up, never down. */
export function aboutText(minutes: number): string {
  const m = Math.max(5, Math.ceil(minutes / 5) * 5);
  if (m < 55) return `about ${m} minutes`;
  const q = Math.ceil((m - 5) / 15) * 15;
  const h = Math.floor(q / 60);
  const rest = q % 60;
  return `about ${h} hour${h === 1 ? "" : "s"}${rest ? ` ${rest} minutes` : ""}`;
}

export function morningPromise(now: number): DeliveryPromise {
  const day = minuteOf(now) < SHOP_HOURS.openMinute ? "this morning" : "tomorrow morning";
  const etaAt = nextMorningAt(now);
  return {
    mode: "NEXT_MORNING", etaAt, etaMinutes: null,
    headline: `Order now, delivered ${day} after 9 AM`,
    notice: { title: "Delivery in the morning", body: `Our delivery partners can't reach you right now. Your order will arrive ${day} after 9 AM.` },
  };
}

function later(now: number, minutes: number | null, why: string, reason?: "BUSY"): DeliveryPromise {
  const when = minutes === null ? "later today" : `in ${aboutText(minutes)}`;
  return {
    ...(reason ? { reason } : {}),
    mode: "LATER_TODAY", etaMinutes: minutes, etaAt: minutes === null ? null : now + minutes * MIN,
    headline: `Delivery ${when}`,
    notice: { title: `Delivery ${when}`, body: `${why} Your order will be delivered ${when}.` },
  };
}

/** What can honestly be said right now. `stores` is every store that could fill the order; null when there is none at all. */
export function promiseNow(stores: StoreNow[], riders: RiderNow[], now: number): DeliveryPromise | null {
  if (stores.length === 0) return null;
  const open = isShopOpen(now);
  if (stores.some((s) => s.online)) {
    if (riders.some((r) => r.open === 0)) {
      return { mode: "INSTANT", etaMinutes: DELIVERY_ETA_MINUTES, etaAt: now + DELIVERY_ETA_MINUTES * MIN, headline: `Delivery in ${DELIVERY_ETA_MINUTES} minutes`, notice: null };
    }
    if (!open) return morningPromise(now);
    // ponytail: a delivery a rider still has counts as half an hour; use the real trip once there are more riders.
    if (riders.length > 0) return later(now, DELIVERY_ETA_MINUTES * (1 + Math.min(...riders.map((r) => r.open))), BUSY_LINE, "BUSY");
    return minuteOf(now) < LAST_HOPE_MINUTE ? later(now, null, "No delivery partner is free right now.") : morningPromise(now);
  }
  const closes = closingAt(now);
  const back = open ? stores.map((s) => s.backAt).filter((t): t is number => t !== null && t < closes && now - t < GIVE_UP_MS) : [];
  if (back.length === 0) return morningPromise(now);
  const next = Math.min(...back);
  const minutes = now - next >= LATE_AFTER_MS ? 60 : Math.ceil(Math.max(0, next - now) / MIN) + DELIVERY_ETA_MINUTES;
  return later(now, minutes, "We are on a short break.");
}

const five = (m: number) => Math.max(5, Math.ceil(m / 5) * 5);
/** Ten minutes wide, and never under ten: packing alone takes five, so "5 to 15 min" would say too much. */
const rangeOf = (minutes: number) => {
  const from = Math.max(10, five(minutes) - 5);
  return { fromMinutes: from, toMinutes: from + 10 };
};

/**
 * The same promise with the real time to this customer. The quick promise stays only when the real time fits in it; a longer
 * one is said as it is, and an order that is long because of the distance alone carries the apology. Far: packing and the road alone
 * take longer than the quick promise, unless the owner has set a distance or a time.
 */
export function withTrip(base: DeliveryPromise, trip: Trip, rules: { fastMinutes: number; farDistanceKm: number | null; farMinutes: number | null }, now: number): DeliveryPromise {
  if (base.mode === "NEXT_MORNING" || base.etaMinutes === null) return base;
  const known = { range: rangeOf(trip.minutes), travel: trip.travel };
  if (trip.minutes <= rules.fastMinutes) return { ...base, ...known };
  const far = rules.farDistanceKm === null && rules.farMinutes === null ? trip.baseMinutes > rules.fastMinutes : (rules.farDistanceKm !== null && trip.km > rules.farDistanceKm) || (rules.farMinutes !== null && trip.baseMinutes > rules.farMinutes);
  const minutes = five(trip.minutes);
  const when = `in ${aboutText(minutes)}`;
  const body = far ? FAR_APOLOGY : base.reason === "BUSY" ? `${BUSY_LINE} Your order will be delivered ${when}.` : `Your order will be delivered ${when}.`;
  return {
    ...known, ...(far ? { reason: "FAR" as const } : base.reason ? { reason: base.reason } : {}),
    mode: "LATER_TODAY", etaMinutes: minutes, etaAt: now + minutes * MIN,
    headline: `Delivery ${when}`,
    notice: { title: `Delivery ${when}`, body },
  };
}

/** The sorry line once the promised time cannot be kept: `minutesLeft` is the live estimate, when there is one. */
export function lateNote(promise: PromiseTime | null, minutesLeft: number | null, now: number): { etaAt: number | null; message: string } | null {
  if (!promise || promise.mode === "NEXT_MORNING" || promise.etaAt === null) return null;
  const expected = now + (minutesLeft ?? 0) * MIN;
  if (expected - promise.etaAt <= 5 * MIN) return null;
  // No live estimate: the delay is said, a time is not made up.
  if (minutesLeft === null) return { etaAt: null, message: "Sorry, your order is running late. We are working on it." };
  return { etaAt: expected, message: `Sorry, your order is running late. It should reach you in ${aboutText(minutesLeft)}.` };
}

const RANK: Record<PromiseMode, number> = { INSTANT: 0, LATER_TODAY: 1, NEXT_MORNING: 2 };
/** A change smaller than this is not worth stopping or messaging a customer for. */
export const SLACK_MS = 15 * MIN;

/** Is `now` a worse promise than the one the customer agreed to? */
export function isLater(agreed: PromiseTime, current: PromiseTime): boolean {
  if (RANK[current.mode] !== RANK[agreed.mode]) return RANK[current.mode] > RANK[agreed.mode];
  if (current.mode === "NEXT_MORNING") return (current.etaAt ?? 0) > (agreed.etaAt ?? Infinity);
  if (agreed.etaAt === null) return false;
  return current.etaAt === null || current.etaAt - agreed.etaAt > SLACK_MS;
}

/** A placed order: its promise is changed only when it can really no longer be kept, so nobody is messaged every 15 minutes. */
export function mustMove(held: PromiseTime, current: PromiseTime, now: number): boolean {
  if (held.mode === "NEXT_MORNING") return false;
  if (current.mode === "NEXT_MORNING") return true;
  if (held.etaAt === null || current.etaAt === null) return false;
  return current.etaAt - held.etaAt > SLACK_MS && held.etaAt - now < DELIVERY_ETA_MINUTES * MIN;
}

const MODES = Object.keys(RANK);
/** Reads a promise from a request or an order; null when there is none or it is malformed. */
export function promiseTimeOf(raw: unknown): PromiseTime | null {
  const p = (raw && typeof raw === "object" ? raw : {}) as Doc;
  if (typeof p.mode !== "string" || !MODES.includes(p.mode)) return null;
  return { mode: p.mode as PromiseMode, etaAt: typeof p.etaAt === "number" && Number.isFinite(p.etaAt) && p.etaAt > 0 ? p.etaAt : null };
}

/** When the stores are offered an order that carries a promise: at once, or the coming 9 am. */
export function promisedOfferTimes(p: PromiseTime, now: number): { offerStartedAt: number; openingAt?: number } {
  if (p.mode !== "NEXT_MORNING") return { offerStartedAt: now };
  const at = nextMorningAt(now);
  return { offerStartedAt: at, openingAt: at };
}

/** The same for an online order at the moment it is paid. One without a promise keeps the shop's hours (lib/shop/slots.ts). */
export function offerTimesFor(order: Doc, now: number): { offerStartedAt: number; openingAt?: number } {
  const p = promiseTimeOf(order.promise);
  return p ? promisedOfferTimes(p, now) : offerTimesAt(now);
}

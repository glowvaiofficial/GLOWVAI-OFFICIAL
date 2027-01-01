// How long a store has to accept a new order. The owner sets it in the admin console (admin_config/vendorRouting): 3 to 5
// minutes, 5 by default. The value is written on each order when it is placed, so an order keeps the time it was promised
// even if the setting changes later.
//
// An order never runs out (owner decision, 25 Dec 2026): when the window ends with no store, the next round starts and the
// same stores are asked again, until one accepts or the customer cancels. While the shop is closed it rests until opening time.
// Pure: no server imports, so the vendor rules, the customer tracking view and the tests all share it.
import { isShopOpen, istInstant, nextOpenAt } from "../shop/slots";

export const OFFER_WINDOW_DEFAULT_MS = 5 * 60_000;
export const OFFER_WINDOW_MIN_MS = 3 * 60_000;
export const OFFER_WINDOW_MAX_MS = 5 * 60_000;
export const OFFER_GRACE_MS = 60_000;
/** A night order's window, counted from opening time: stores come online one after another, so 5 minutes would be too short. */
export const NIGHT_OFFER_WINDOW_MS = 60 * 60_000;

export interface VendorRouting {
  /** The response time in seconds (180 to 300). */
  responseSeconds: number;
  /** Vendor ranking (lib/vendor/ranking.ts): when true a new order is pushed to the best-ranked stores first. Off by default. */
  rankingEnabled: boolean;
  /** Order capacity (lib/vendor/capacity.ts): a store with this many active orders is skipped for new offers. 0 = no limit (default). */
  maxActiveOrders: number;
}
export const MAX_ACTIVE_ORDERS_CEILING = 500;
export const DEFAULT_VENDOR_ROUTING: VendorRouting = { responseSeconds: OFFER_WINDOW_DEFAULT_MS / 1000, rankingEnabled: false, maxActiveOrders: 0 };

/** Reads the stored setting; anything missing or out of range falls back to the nearest allowed value. */
export function cleanVendorRouting(raw: unknown): VendorRouting {
  const r = (raw ?? {}) as { responseSeconds?: unknown; rankingEnabled?: unknown; maxActiveOrders?: unknown };
  const n = Number(r.responseSeconds);
  const rankingEnabled = r.rankingEnabled === true;
  const cap = Math.floor(Number(r.maxActiveOrders));
  const maxActiveOrders = Number.isFinite(cap) && cap > 0 ? Math.min(cap, MAX_ACTIVE_ORDERS_CEILING) : 0;
  if (!Number.isFinite(n)) return { ...DEFAULT_VENDOR_ROUTING, rankingEnabled, maxActiveOrders };
  return { responseSeconds: Math.min(OFFER_WINDOW_MAX_MS / 1000, Math.max(OFFER_WINDOW_MIN_MS / 1000, Math.round(n))), rankingEnabled, maxActiveOrders };
}

type OfferTimes = { offerWindowMs?: unknown; offerStartedAt?: unknown; openingAt?: unknown };

/** Placed while the stores were closed, and still on that first offer. An order offered again later has a newer offerStartedAt. */
export const isNightOffer = (order: OfferTimes | null | undefined): boolean =>
  typeof order?.openingAt === "number" && order.openingAt > 0 && order.openingAt === order.offerStartedAt;

/**
 * When the stores are asked (again), or null when nothing holds the order: a night order before opening time, or an order that
 * got through its first round and is still waiting when the shop closes. The first round is always finished.
 */
export function heldUntil(order: (OfferTimes & { createdAt?: unknown }) | null | undefined, now: number): number | null {
  if (isNightOffer(order) && Number(order!.openingAt) > now) return Number(order!.openingAt);
  const start = offerStartOf(order);
  if (start <= 0 || isShopOpen(now)) return null;
  const waited = now - start;
  return waited >= 0 && waited < offerWindowOf(order) ? null : nextOpenAt(now);
}

/** From this hour riders may be asked for an order that was placed for the morning. */
export const MORNING_RIDE_HOUR = 7;

/** A store that is open at night may take and pack a night order at once, but nobody rides to a sleeping customer: when riders
 *  may be asked, or null when they may be asked now. */
export function rideHeldUntil(order: OfferTimes | null | undefined, now: number): number | null {
  const opens = Number(order?.openingAt);
  if (!Number.isFinite(opens) || opens <= 0) return null;
  const from = istInstant(opens, 0, MORNING_RIDE_HOUR);
  return now < from ? from : null;
}

/** The window this order was promised (its own stored value, else the default). */
export function offerWindowOf(order: OfferTimes | null | undefined): number {
  if (isNightOffer(order)) return NIGHT_OFFER_WINDOW_MS;
  const n = Number(order?.offerWindowMs);
  return Number.isFinite(n) && n >= OFFER_WINDOW_MIN_MS && n <= OFFER_WINDOW_MAX_MS ? Math.round(n) : OFFER_WINDOW_DEFAULT_MS;
}

/**
 * When stores started being offered the order. An online order is offered once its payment is confirmed (offerStartedAt), not
 * when checkout began. Cash orders and older orders have no such field: they are offered from the moment they were placed.
 */
export function offerStartOf(order: { offerStartedAt?: unknown; createdAt?: unknown } | null | undefined): number {
  const started = order?.offerStartedAt;
  if (typeof started === "number" && Number.isFinite(started) && started > 0) return started;
  const created = Number(order?.createdAt);
  return Number.isFinite(created) ? created : 0;
}

/** How long the first round takes. After it the customer is told that we are still asking. */
export const firstRoundOf = (order: OfferTimes | null | undefined): number => offerWindowOf(order) + OFFER_GRACE_MS;

/** When the round running now ends: the first window, then one ordinary window after another. */
export function roundEndsAt(order: (OfferTimes & { createdAt?: unknown }) | null | undefined, now: number): number {
  const first = offerStartOf(order) + offerWindowOf(order);
  if (now < first) return first;
  const round = isNightOffer(order) ? offerWindowOf({ offerWindowMs: order!.offerWindowMs }) : offerWindowOf(order);
  return first + (Math.floor((now - first) / round) + 1) * round;
}

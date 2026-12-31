// The loud new-order ring: which phones get it, and when it may ring again. Pure: no server imports, so tests can load it.
// The wired version (Firestore and FCM) is in ./notify.ts.
import { heldUntil, offerStartOf } from "./offerWindow";
import { isUnassigned, offerBlock } from "./orders";
import type { OperatingVendor } from "./state";

type Doc = Record<string, unknown>;

/** The Android channel with the long ring. Only vendor builds that created it say so when they register. */
export const RING_CHANNEL = "new-orders-ring";
/** The sound file name (without .wav) inside the vendor app. */
export const RING_SOUND = "new_order_ring";

/** The ringChannel of a push-token body. Anything but the one known channel means the ordinary channel: never a refusal, so a store cannot lose its alerts over it. */
export function parseRingChannel(body: unknown): typeof RING_CHANNEL | null {
  const value = body && typeof body === "object" ? (body as Doc).ringChannel : undefined;
  return value === RING_CHANNEL ? RING_CHANNEL : null;
}

/** A repeat for the same order replaces the earlier notification (same tag) and rings again. */
export const offerTag = (orderId: string): string => `offer-${orderId}`;

export const ringNotification = (orderId: string) => ({ channelId: RING_CHANNEL, sound: RING_SOUND, tag: offerTag(orderId) });

/** At least this long between two rings of one order at one store. */
export const RING_GAP_MS = 45_000;
/** Two orders that open together (the night orders at 9 am) are one alert: the store sees them both when it opens the app. */
export const RING_TOGETHER_MS = 30_000;

/** Whether the store's phones may ring for this order now. `last` is the store's latest alert (vendorRingSlots/{uid}). */
export const alertFree = (last: Doc | undefined, orderId: string, now: number): boolean =>
  !last || last.orderId === orderId || now - (Number(last.at) || 0) >= RING_TOGETHER_MS;

/** This many repeats come that close together. After them the store is still rung, but only every RING_LATER_GAP_MS. */
export const RING_FAST_REPEATS = 5;
export const RING_LATER_GAP_MS = 2 * 60_000;
/** How often a waiting order looks for stores that were not asked yet: one that came online or got the item in meanwhile. */
export const POOL_GAP_MS = 5 * 60_000;
/** Before this age the order's own first call to the stores is still running. */
export const POOL_MIN_AGE_MS = 60_000;

/** `poolAt` is when the stores were last looked up for this order (vendorOfferRings/{orderId}). */
export const poolDue = (order: Doc, poolAt: unknown, now: number): boolean =>
  orderStillRinging(order, now) && now - offerStartOf(order) >= POOL_MIN_AGE_MS && now - (Number(poolAt) || 0) >= POOL_GAP_MS;

/** How often one server instance looks at one order for a repeat when the customer's tracking screen (a poll every 6 s) asks. */
export const RING_CHECK_GAP_MS = 15_000;
const RING_CHECKS_KEPT = 500;

/** True, and noted in `seen`, when this order has not been looked at for RING_CHECK_GAP_MS. */
export function ringCheckDue(seen: Map<string, number>, orderId: string, now: number): boolean {
  const last = seen.get(orderId);
  if (last !== undefined && now - last < RING_CHECK_GAP_MS) return false;
  if (seen.size >= RING_CHECKS_KEPT) seen.clear();
  seen.set(orderId, now);
  return true;
}

export interface RingEntry {
  lastAt: number;
  repeats: number;
}

/** One store's entry in vendorOfferRings/{orderId}; null when this store was never rung for the order. */
export function ringEntryOf(ringDoc: Doc | undefined, uid: string): RingEntry | null {
  const e = ((ringDoc?.stores ?? {}) as Record<string, Doc | undefined>)[uid];
  const lastAt = Number(e?.lastAt);
  if (!e || !Number.isFinite(lastAt) || lastAt <= 0) return null;
  const repeats = Number(e.repeats ?? 0);
  // An unreadable count must not allow the fast rings for ever.
  return { lastAt, repeats: Number.isFinite(repeats) ? repeats : RING_FAST_REPEATS };
}

export const ringDue = (entry: RingEntry | null, now: number): entry is RingEntry =>
  entry !== null && now - entry.lastAt >= (entry.repeats < RING_FAST_REPEATS ? RING_GAP_MS : RING_LATER_GAP_MS);

/** The order is still waiting for a store, and stores may be rung now. It never runs out: only a store or a cancellation ends it. */
export function orderStillRinging(order: Doc | undefined, now: number): order is Doc {
  if (!order || order.status !== "PLACED" || !isUnassigned(order)) return false;
  // Nobody is rung for it before opening time.
  return heldUntil(order, now) === null && offerStartOf(order) > 0;
}

/** Every condition for one more ring, on data just read. */
export function mayRingAgain(a: { order: Doc | undefined; overlay: Doc | undefined; vendor: OperatingVendor; entry: RingEntry | null; now: number }): boolean {
  if (!orderStillRinging(a.order, a.now) || !ringDue(a.entry, a.now)) return false;
  // Staff already moved or cancelled the order.
  const fulfilment = String(a.overlay?.fulfilment ?? "");
  if (fulfilment && fulfilment !== "CREATED") return false;
  return offerBlock(a.order, a.vendor, a.now) === null;
}

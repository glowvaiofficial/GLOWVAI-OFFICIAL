// The loud new-order ring: which phones get it, and when it may ring again. Pure: no server imports, so tests can load it.
// The wired version (Firestore and FCM) is in ./notify.ts.
import { offerWindowOf } from "./offerWindow";
import { OFFER_PUSH_FRESHNESS_MS, isUnassigned, offerBlock } from "./orders";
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
/** Repeats after the first ring, per order and store. */
export const RING_MAX_REPEATS = 4;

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
  // An unreadable count must not allow endless ringing.
  return { lastAt, repeats: Number.isFinite(repeats) ? repeats : RING_MAX_REPEATS };
}

export const ringDue = (entry: RingEntry | null, now: number): entry is RingEntry =>
  entry !== null && entry.repeats < RING_MAX_REPEATS && now - entry.lastAt >= RING_GAP_MS;

/** The order is still waiting for a store and inside the window it was promised. */
export function orderStillRinging(order: Doc | undefined, now: number): order is Doc {
  if (!order || order.status !== "PLACED" || !isUnassigned(order)) return false;
  const placedAt = Number(order.createdAt);
  return Number.isFinite(placedAt) && placedAt > 0 && now - placedAt < offerWindowOf(order);
}

/** Every condition for one more ring, on data just read. */
export function mayRingAgain(a: { order: Doc | undefined; overlay: Doc | undefined; vendor: OperatingVendor; entry: RingEntry | null; now: number }): boolean {
  if (!orderStillRinging(a.order, a.now) || !ringDue(a.entry, a.now)) return false;
  // Staff already moved or cancelled the order.
  const fulfilment = String(a.overlay?.fulfilment ?? "");
  if (fulfilment && fulfilment !== "CREATED") return false;
  // The store may have closed the app (that is who the ring is for), so the push freshness applies, not the 3-minute one.
  if (a.vendor.lastSeenAt === null || a.now - a.vendor.lastSeenAt > OFFER_PUSH_FRESHNESS_MS) return false;
  return offerBlock(a.order, a.vendor, a.now, { ignoreFreshness: true }) === null;
}

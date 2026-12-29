// Rings the store(s) that may take a waiting order now, after staff offered it again or a store gave it back. Reads the
// order and never changes it. The store calls are passed in, so the rules can be tested; the live ones are in ./route.ts.
import type { Firestore } from "firebase-admin/firestore";
import { orderStillRinging, RING_FAST_REPEATS, RING_GAP_MS } from "@/lib/vendor/offerRing";
import { offerStartOf } from "@/lib/vendor/offerWindow";
import { orderPincode } from "@/lib/vendor/orders";

type Doc = Record<string, unknown>;

export interface RingDeps {
  /** The store is open, may take the order and has the items. */
  canTake: (vendorUid: string, order: Doc) => Promise<boolean>;
  ringStore: (vendorUid: string, orderId: string) => Promise<unknown>;
  ringPool: (store: Firestore, orderId: string, pincode: string) => Promise<unknown>;
  repeat: (store: Firestore, placed: { id: string; order: Doc }[]) => Promise<unknown>;
  wait: (ms: number) => Promise<unknown>;
}

/** When the order was last offered: staff offering it again starts a new offer without moving the first one's start time. */
export const offeredAtOf = (order: Doc | undefined): number => Math.max(offerStartOf(order), Number((order?.dispatch as Doc | undefined)?.reofferedAt) || 0);

/** Forgets the rings of the earlier offer: its used-up fast repeats would otherwise slow the new offer down. */
export async function forgetRings(store: Firestore, orderId: string): Promise<void> {
  try {
    await store.collection("vendorOfferRings").doc(orderId).delete();
  } catch (err) {
    // The first ring does not need it.
    console.error("[ring-offer] ring record not cleared", (err as { code?: string })?.code ?? "UNKNOWN");
  }
}

/**
 * Clears the rings of the earlier offer, once per offer. False when this same offer was already rung this way: a repeated or
 * replayed call must not give the stores a fresh set of rings.
 */
export async function claimOffer(store: Firestore, orderId: string, offeredAt: number): Promise<boolean> {
  try {
    const ref = store.collection("vendorOfferRings").doc(orderId);
    return await store.runTransaction(async (tx) => {
      if ((await tx.get(ref)).data()?.ringOfferFor === offeredAt) return false;
      tx.set(ref, { orderId, ringOfferFor: offeredAt, stores: {} });
      return true;
    });
  } catch (err) {
    // A store that is not told about the order is worse than one ring too many.
    console.error("[ring-offer] offer not claimed", (err as { code?: string })?.code ?? "UNKNOWN");
    return true;
  }
}

/** The one store staff sent the order to, while that lasts. */
export function activeTarget(order: Doc, now: number): string | null {
  const d = (order.dispatch ?? {}) as Doc;
  return typeof d.targetVendorUid === "string" && d.targetVendorUid && Number(d.targetUntil) > now ? d.targetVendorUid : null;
}

export async function ringOffer(store: Firestore, orderId: string, deps: RingDeps): Promise<void> {
  const read = async () => (await store.collection("orders").doc(orderId).get()).data() as Doc | undefined;
  const order = await read();
  if (!orderStillRinging(order, Date.now())) return;
  if (!(await claimOffer(store, orderId, offeredAtOf(order)))) return;
  const target = activeTarget(order, Date.now());
  if (!target) {
    await deps.ringPool(store, orderId, orderPincode(order)); // keeps ringing by itself
    return;
  }
  // Rung directly: the pool looks at a limited number of stores and could miss this one.
  if (!(await deps.canTake(target, order))) return;
  await deps.ringStore(target, orderId);
  for (let i = 0; i < RING_FAST_REPEATS; i++) {
    await deps.wait(RING_GAP_MS + 1_000);
    // One failed read must not end the rings.
    try {
      const latest = await read();
      if (!orderStillRinging(latest, Date.now())) return;
      await deps.repeat(store, [{ id: orderId, order: latest }]);
    } catch (err) {
      console.error("[ring-offer] ring round failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  }
}

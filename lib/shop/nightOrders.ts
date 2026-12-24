// Orders placed while the stores were closed are held until opening time (lib/shop/slots.ts offerTimesAt). This rings the
// stores for them once they open. It runs from the 9 am schedule (app/api/cron/open-shop) and from every order sweep
// (lib/shop/waitingOrders.ts), so a late or missed schedule only means the first open app of the morning starts the rings.
import type { Firestore } from "firebase-admin/firestore";
import { activeTarget, claimOffer } from "@/app/api/shop/internal/ring-offer/ringOffer";
import { orderStillRinging } from "@/lib/vendor/offerRing";
import { isNightOffer } from "@/lib/vendor/offerWindow";
import { orderPincode } from "@/lib/vendor/orders";

type Doc = Record<string, unknown>;

export interface NightDeps {
  ringPool: (store: Firestore, orderId: string, pincode: string) => Promise<unknown>;
  claim?: typeof claimOffer;
}

/** A night order whose stores have opened and which still waits for one. An order staff sent to one store was rung by them. */
export const isDueNightOrder = (order: Doc, now: number): boolean => isNightOffer(order) && orderStillRinging(order, now) && activeTarget(order, now) === null;

/** Rings the stores once for each night order that is due. Safe to repeat: each order is claimed first. Never throws. */
export async function releaseNightOrders(store: Firestore, placed: { id: string; order: Doc }[], now: number, deps: NightDeps): Promise<number> {
  const claim = deps.claim ?? claimOffer;
  let released = 0;
  for (const p of placed) {
    try {
      if (!isDueNightOrder(p.order, now) || !(await claim(store, p.id, Number(p.order.openingAt)))) continue;
      await deps.ringPool(store, p.id, orderPincode(p.order));
      released += 1;
    } catch (err) {
      console.error("[night-orders] release failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  }
  return released;
}

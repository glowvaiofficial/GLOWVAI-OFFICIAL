import { runAfter } from "@/lib/shop/timing";
import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { riderRoute } from "@/lib/rider/http";
import { acceptOffer } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

// First accept wins (one transaction). Anyone else gets 409 OFFER_TAKEN. After this the order shows in GET /api/rider/deliveries.
export const POST = riderRoute<{ orderId: string }>(
  { route: "offer-accept", write: true, auth: true, ip: { max: DISPATCH_LIMITS.offerAction.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.offerAction.partner, windowMs: 60_000 } },
  async ({ partner, params }) => {
    const out = await acceptOffer(partner!, params.orderId);
    if ((out as { alreadyYours?: boolean }).alreadyYours) return { body: { orderId: params.orderId, accepted: true } };
    // The order log records the assignment, and the store is told a delivery partner is coming (both after the answer).
    await runAfter("order log: partner assigned", () => logOrderEvent(params.orderId, "rider_assigned", "Delivery partner"));
    await runAfter("store: rider coming", () => notifyStoreOfOrder(params.orderId, "rider_coming"));
    return { body: out };
  },
);

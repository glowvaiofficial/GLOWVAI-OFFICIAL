import { riderRoute } from "@/lib/rider/http";
import { acceptOffer } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

// First accept wins (one transaction). Anyone else gets 409 OFFER_TAKEN. After this the order shows in GET /api/rider/deliveries.
export const POST = riderRoute<{ orderId: string }>(
  { route: "offer-accept", write: true, auth: true, ip: { max: DISPATCH_LIMITS.offerAction.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.offerAction.partner, windowMs: 60_000 } },
  async ({ partner, params }) => ({ body: await acceptOffer(partner!, params.orderId) }),
);

import { riderRoute } from "@/lib/rider/http";
import { declineOffer } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

// Body: { reason?: TOO_FAR | VEHICLE_PROBLEM | OFF_DUTY | OTHER }. The offer is not shown to this rider again.
export const POST = riderRoute<{ orderId: string }>(
  { route: "offer-decline", write: true, auth: true, ip: { max: DISPATCH_LIMITS.offerAction.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.offerAction.partner, windowMs: 60_000 } },
  async ({ partner, params, body }) => ({ body: await declineOffer(partner!, params.orderId, body.reason) }),
);

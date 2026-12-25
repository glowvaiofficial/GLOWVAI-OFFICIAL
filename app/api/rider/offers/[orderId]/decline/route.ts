import { riderRoute } from "@/lib/rider/http";
import { declineOffer } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";
// Riders go on being asked after the answer.
export const maxDuration = 300;

// Body: { reason?: TOO_FAR | VEHICLE_PROBLEM | OFF_DUTY | OTHER, note? }. Once per order: if nobody else takes it, it comes back and a
// second decline answers 409 DECLINE_USED.
export const POST = riderRoute<{ orderId: string }>(
  { route: "offer-decline", write: true, auth: true, ip: { max: DISPATCH_LIMITS.offerAction.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.offerAction.partner, windowMs: 60_000 } },
  async ({ partner, params, body }) => ({ body: await declineOffer(partner!, params.orderId, body.reason, body.note) }),
);

import { riderRoute } from "@/lib/rider/http";
import { checkOrderId, markDeparted } from "@/lib/rider/deliveries";

export const dynamic = "force-dynamic";

// The partner has the order and is leaving for the customer ("Start delivery" on the customer step). Idempotent: the first
// call records `riderDepartedAt`, adds the order event and tells the customer "Your rider is on the way"; a repeat does nothing.
export const POST = riderRoute<{ orderId: string }>(
  { route: "depart", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ partner, params }) => {
    const orderId = checkOrderId(params.orderId);
    const result = await markDeparted(partner!, orderId);
    return { body: { departed: result.departed } };
  },
);

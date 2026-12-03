import { riderRoute } from "@/lib/rider/http";
import { checkOrderId, markArrived } from "@/lib/rider/deliveries";

export const dynamic = "force-dynamic";

// The partner is at the drop point. This is what lets the customer see the delivery code (tracking stage 8).
export const POST = riderRoute<{ orderId: string }>(
  { route: "arrived", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ partner, params }) => {
    const orderId = checkOrderId(params.orderId);
    const result = await markArrived(partner!, orderId);
    return { body: { arrived: result.arrived } };
  },
);

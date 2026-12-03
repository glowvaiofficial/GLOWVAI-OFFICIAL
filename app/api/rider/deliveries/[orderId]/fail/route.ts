import { riderRoute } from "@/lib/rider/http";
import { checkOrderId } from "@/lib/rider/deliveries";
import { failDelivery } from "@/lib/rider/portal";
export const dynamic = "force-dynamic";

export const POST = riderRoute<{ orderId: string }>(
  { route: "fail", write: true, auth: true, ip: { max: 40, windowMs: 60_000 }, partner: { max: 10, windowMs: 60_000 } },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    return { body: await failDelivery(partner!, orderId, body.reason, body.note) };
  },
);

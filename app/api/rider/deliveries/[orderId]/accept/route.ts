import { riderRoute } from "@/lib/rider/http";
import { checkOrderId } from "@/lib/rider/deliveries";
import { acceptJob } from "@/lib/rider/portal";
export const dynamic = "force-dynamic";

export const POST = riderRoute<{ orderId: string }>(
  { route: "accept", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    return { body: await acceptJob(partner!, orderId) };
  },
);

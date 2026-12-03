import { riderRoute } from "@/lib/rider/http";
import { checkOrderId } from "@/lib/rider/deliveries";
import { declineJob } from "@/lib/rider/portal";
export const dynamic = "force-dynamic";

export const POST = riderRoute<{ orderId: string }>(
  { route: "decline", write: true, auth: true, ip: { max: 40, windowMs: 60_000 }, partner: { max: 20, windowMs: 60_000 } },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    return { body: await declineJob(partner!, orderId, body.reason, body.note) };
  },
);

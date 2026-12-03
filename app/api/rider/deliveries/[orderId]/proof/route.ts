import { riderRoute } from "@/lib/rider/http";
import { checkOrderId } from "@/lib/rider/deliveries";
import { saveProof } from "@/lib/rider/portal";
export const dynamic = "force-dynamic";

export const POST = riderRoute<{ orderId: string }>(
  { route: "proof", write: true, auth: true, ip: { max: 30, windowMs: 60_000 }, partner: { max: 10, windowMs: 60_000 }, maxBody: 150_000 },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    return { body: await saveProof(partner!, orderId, body.photo) };
  },
);

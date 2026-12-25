import { riderRoute } from "@/lib/rider/http";
import { checkOrderId, saveLateReason } from "@/lib/rider/deliveries";

export const dynamic = "force-dynamic";

// Why a delivery I completed ran late: { reason, note? } (lib/shop/askedReasons.ts). Only the rider who delivered it, once.
export const POST = riderRoute<{ orderId: string }>(
  { route: "late-reason", write: true, auth: true, ip: { max: 30, windowMs: 60_000 }, partner: { max: 10, windowMs: 60_000 } },
  async ({ partner, params, body }) => ({ body: await saveLateReason(partner!, checkOrderId(params.orderId), body.reason, body.note) }),
);

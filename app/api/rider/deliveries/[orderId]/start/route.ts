import { RiderError } from "@/lib/rider/errors";
import { riderRoute } from "@/lib/rider/http";
import { checkOrderId, startDelivery } from "@/lib/rider/deliveries";
import { CODE_PATTERN } from "@/lib/rider/pin";

export const dynamic = "force-dynamic";

// Pickup: the partner types the 4-digit PICKUP CODE the store shows. Right code: the order becomes OUT_FOR_DELIVERY and
// the drop address and phone are returned. Five wrong codes lock the pickup for 30 minutes. The code is never echoed or logged.
export const POST = riderRoute<{ orderId: string }>(
  { route: "start", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!CODE_PATTERN.test(code)) throw new RiderError("INVALID_INPUT", 400, "Enter the 4-digit pickup code the store shows you.");
    const out = await startDelivery(partner!, orderId, Date.now(), code);
    if (out.wrong) {
      if (out.lockedMs > 0) throw new RiderError("CODE_LOCKED", 423, "Too many wrong pickup codes. Wait 30 minutes or ask the store.", 30 * 60);
      throw new RiderError("WRONG_CODE", 400, `That pickup code is not right. ${out.attemptsLeft} ${out.attemptsLeft === 1 ? "try" : "tries"} left.`);
    }
    return { body: { delivery: out.order } };
  },
);

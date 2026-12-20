import { riderRoute } from "@/lib/rider/http";
import { cancelQr } from "@/lib/rider/codQrStore";

export const dynamic = "force-dynamic";

// Closes the door QR at Razorpay so the rider can take cash. If the customer had already paid, the answer is PAID and cash
// stays refused.
export const POST = riderRoute<{ orderId: string }>(
  { route: "qr-cancel", write: true, auth: true, ip: { max: 40, windowMs: 60_000 }, partner: { max: 15, windowMs: 60_000 } },
  async ({ partner, params }) => ({ body: await cancelQr(partner!, params.orderId) }),
);

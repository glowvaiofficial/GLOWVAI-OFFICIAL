import { riderRoute } from "@/lib/rider/http";
import { createQr, readQrState } from "@/lib/rider/codQrStore";

export const dynamic = "force-dynamic";

// COD at the door: a dynamic UPI QR for the exact order total (read from the stored order, never from the request). The
// money goes to GlowVai's Razorpay account and is not rider cash. At most 5 QR codes per order.
export const POST = riderRoute<{ orderId: string }>(
  { route: "qr-create", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 10, windowMs: 60_000 } },
  async ({ partner, params }) => ({ body: await createQr(partner!, params.orderId) }),
);

// The rider polls this about every 3 seconds: one read of the order document.
export const GET = riderRoute<{ orderId: string }>(
  { route: "qr-state", write: false, auth: true, ip: { max: 300, windowMs: 60_000 }, partner: { max: 60, windowMs: 60_000 } },
  async ({ partner, params }) => ({ body: await readQrState(partner!, params.orderId) }),
);

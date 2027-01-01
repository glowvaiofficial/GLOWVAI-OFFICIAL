import { NextRequest } from "next/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { notifyRiderOfOrder } from "@/lib/shop/roleNotify";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

// Server-to-server only: the GlowVai admin console calls it after staff gave an order to a rider, so the rider's phone says so.
// Signed with INTERNAL_API_SECRET. Answers at once; the push goes to the rider the order names now, in fixed words. It never
// assigns anything itself. Body: { orderId }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-rider-assigned", 60);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > 1024) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: verified.reason === "STALE" ? "Request timestamp is missing or more than 5 minutes off." : "Request signature is not valid." }, 401);
  let body: { orderId?: unknown } | null;
  try {
    body = JSON.parse(raw) as { orderId?: unknown } | null;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const orderId = body?.orderId;
  if (typeof orderId !== "string" || !ORDER_ID_RE.test(orderId)) return json({ ok: false, code: "BAD_REQUEST", error: "orderId is missing or invalid." }, 400);

  deferAfterResponse(() => notifyRiderOfOrder(orderId, "assigned"));
  return json({ ok: true });
}

import { NextRequest } from "next/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { db, json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { notifyOfferPool, notifyVendorOffer, repeatOfferRings } from "@/lib/vendor/notify";
import { ordersWithStock } from "@/lib/vendor/offerStock";
import { offerBlock } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { ORDER_ID_RE } from "@/lib/vendor/validation";
import { ringOffer, type RingDeps } from "./ringOffer";

export const dynamic = "force-dynamic";
// The stores are rung after the answer, for as long as the new offer lasts.
export const maxDuration = 300;

const live: RingDeps = {
  async canTake(uid, order) {
    if (offerBlock(order, operatorOf(await loadVendor(uid, { fresh: true })), Date.now()) !== null) return false;
    return (await ordersWithStock(uid, [{ order, item: uid }])).length === 1;
  },
  ringStore: notifyVendorOffer,
  ringPool: notifyOfferPool,
  repeat: repeatOfferRings,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// Server-to-server only: the GlowVai admin console calls it after it offered an order again. Signed with INTERNAL_API_SECRET.
// Answers at once, then rings the store staff chose, or every store that may take the order. It never changes the order.
// Body: { orderId }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-ring-offer", 60);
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

  deferAfterResponse(() => ringOffer(db(), orderId, live));
  return json({ ok: true });
}

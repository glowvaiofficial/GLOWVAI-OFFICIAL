import { NextRequest, after } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { askInRounds, parseKeepRequest } from "@/lib/shop/keepOffering";
import { orderStillRinging } from "@/lib/vendor/offerRing";
import { repeatOfferRings } from "@/lib/vendor/notify";

export const dynamic = "force-dynamic";
// The rounds run after the answer, inside this limit (SESSION_MS is shorter).
export const maxDuration = 300;

// Server-to-server only: the shop asks itself (lib/vendor/notify.ts keepRinging) to go on offering an order no store has taken
// yet. Signed with INTERNAL_API_SECRET. Answers at once, then asks the stores again for a few minutes. Every round reads the
// order again and each ring is claimed first, so a repeated request rings nobody twice. It never changes the order.
// Body: { orderId }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-keep-offering", 120);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > 1024) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: verified.reason === "STALE" ? "Request timestamp is missing or more than 5 minutes off." : "Request signature is not valid." }, 401);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const orderId = parseKeepRequest(body);
  if (!orderId) return json({ ok: false, code: "BAD_REQUEST", error: "orderId is missing or invalid." }, 400);

  after(() =>
    askInRounds(async () => {
      const store = db();
      const order = (await store.collection("orders").doc(orderId).get()).data();
      if (!orderStillRinging(order, Date.now())) return false;
      await repeatOfferRings(store, [{ id: orderId, order }]);
      return true;
    }),
  );
  return json({ ok: true });
}

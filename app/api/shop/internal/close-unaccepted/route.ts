import { NextRequest, after } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { closesUnaccepted, closeWaitMs, parseCloseRequest } from "@/lib/shop/closeUnaccepted";
import { expireUnacceptedOrder } from "@/lib/shop/expireOrders";

export const dynamic = "force-dynamic";
// The wait happens after the answer, inside this limit (CLOSE_MAX_WAIT_MS is shorter).
export const maxDuration = 300;

// Server-to-server only: the shop asks itself (lib/vendor/notify.ts keepRinging) to close a cash order if no store accepts
// it in time. Signed with INTERNAL_API_SECRET. Answers at once, then waits until the offer is over and closes the order.
// The close checks the order again, so a repeated request, or an order a store took meanwhile, changes nothing.
// Body: { orderId }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-close-unaccepted", 120);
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
  const orderId = parseCloseRequest(body);
  if (!orderId) return json({ ok: false, code: "BAD_REQUEST", error: "orderId is missing or invalid." }, 400);

  after(async () => {
    try {
      const store = db();
      const order = (await store.collection("orders").doc(orderId).get()).data();
      if (!closesUnaccepted(order)) return;
      await new Promise((resolve) => setTimeout(resolve, closeWaitMs(order, Date.now())));
      await expireUnacceptedOrder(store, orderId);
    } catch (err) {
      console.error("[close-unaccepted] failed", (err as { code?: string })?.code ?? "UNKNOWN");
    }
  });
  return json({ ok: true });
}

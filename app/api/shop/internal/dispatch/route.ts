import { NextRequest } from "next/server";
import { json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { runDispatch } from "@/lib/rider/dispatch/service";
import { RiderError } from "@/lib/rider/errors";

export const dynamic = "force-dynamic";

// Server-to-server only: the GlowVai admin console re-runs dispatch for an order, or offers it to one rider for a while.
// Signed with INTERNAL_API_SECRET. Body: { orderId, action: "RERUN" | "TARGET", partnerId?, seconds?, actor }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-dispatch", 60);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > 2048) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: verified.reason === "STALE" ? "Request timestamp is missing or more than 5 minutes off." : "Request signature is not valid." }, 401);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const actor = typeof body.actor === "string" && body.actor.trim() ? body.actor.trim().slice(0, 60) : "Staff";
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  try {
    if (body.action === "RERUN") return json({ ok: true, ...(await runDispatch(orderId, { reset: true, actor })) });
    if (body.action === "TARGET") {
      const partnerId = typeof body.partnerId === "string" ? body.partnerId : "";
      const seconds = typeof body.seconds === "number" && Number.isFinite(body.seconds) ? body.seconds : 120;
      if (!partnerId || partnerId.length > 128) return json({ ok: false, code: "INVALID_INPUT", error: "Choose a rider." }, 400);
      return json({ ok: true, ...(await runDispatch(orderId, { target: { partnerId, seconds }, actor })) });
    }
    return json({ ok: false, code: "INVALID_INPUT", error: "Choose RERUN or TARGET." }, 400);
  } catch (err) {
    if (err instanceof RiderError) return json({ ok: false, code: err.code, error: err.message }, err.status);
    return json({ ok: false, code: "INTERNAL_ERROR", error: "The change could not be saved. Nothing was changed. Try again." }, 500);
  }
}

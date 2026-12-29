import { NextRequest } from "next/server";
import { json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { recordStaffResult } from "@/lib/rider/staffResult";
import { RiderError } from "@/lib/rider/errors";

export const dynamic = "force-dynamic";

// Server-to-server only: staff record how a delivery ended when the rider cannot do it in the app. Signed with
// INTERNAL_API_SECRET. Body: { orderId, outcome: DELIVERED | FAILED, note, cashTaken?, actor }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-delivery-result", 60);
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
  const actor = typeof body.actor === "string" && body.actor.trim() ? body.actor.trim() : "Staff";
  try {
    const out = await recordStaffResult({ orderId: body.orderId, outcome: body.outcome, note: body.note, cashTaken: body.cashTaken, actor });
    return json({ ok: true, ...out });
  } catch (err) {
    if (err instanceof RiderError) return json({ ok: false, code: err.code, error: err.message }, err.status);
    return json({ ok: false, code: "INTERNAL_ERROR", error: "The change could not be saved. Nothing was changed. Try again." }, 500);
  }
}

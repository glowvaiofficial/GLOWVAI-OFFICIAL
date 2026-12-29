import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { ORDER_ID_PATTERN } from "@/lib/shop/orderState";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { creditClaim } from "@/lib/refundProgram/credit";

export const dynamic = "force-dynamic";

// Server to server only: the admin panel asks for an approved Refund Program claim to be paid as GlowVai Money. Signed with
// INTERNAL_API_SECRET. Body: { claimId, actor }. The amount is never taken from the request: it is the one approved on the
// claim. The credit and the claim's new status are one transaction, and a repeat changes nothing.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-refund-program", 30);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > 2048) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: "Request signature is not valid." }, 401);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const claimId = typeof body?.claimId === "string" ? body.claimId : "";
  const actor = typeof body?.actor === "string" ? body.actor.slice(0, 80) : "";
  if (!ORDER_ID_PATTERN.test(claimId) || actor.length < 2) return json({ ok: false, code: "BAD_REQUEST", error: "Send claimId and actor." }, 400);
  try {
    const r = await creditClaim(db(), claimId, actor, Date.now());
    return r.ok ? json(r) : json({ ok: false, code: r.code, error: r.error }, 409);
  } catch {
    return json({ ok: false, code: "INTERNAL_ERROR", error: "The credit could not be saved. Try again: it is never added twice." }, 500);
  }
}

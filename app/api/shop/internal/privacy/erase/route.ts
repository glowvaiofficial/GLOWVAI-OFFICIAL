import { NextRequest } from "next/server";
import { adminAuth, db, json, limitByIp, text } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { eraseCustomer } from "@/lib/shop/privacy/erasure";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2048;

// Erases a customer's personal data when staff complete a deletion request. Called by the GlowVai admin panel, server to
// server, signed with INTERNAL_API_SECRET (the same signing as the refund route). The request must exist for this customer
// and be in progress. Refused while an order is in progress. Idempotent: a repeat call returns alreadyErased.
// Body: { uid, requestId, actor }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-privacy-erase", 30);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: "Request signature is not valid." }, 401);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const uid = text(body.uid, 128);
  const requestId = text(body.requestId, 140);
  const actor = text(body.actor, 80);
  if (!/^[A-Za-z0-9_:-]{6,128}$/.test(uid) || !/^[A-Za-z0-9_-]{6,140}$/.test(requestId) || actor.length < 2) {
    return json({ ok: false, code: "BAD_REQUEST", error: "Send uid, requestId and actor." }, 400);
  }
  try {
    const result = await eraseCustomer(db(), adminAuth(), { uid, requestId, actor, now: Date.now() });
    if (!result.ok) return json({ ok: false, code: result.code, error: result.message }, 409);
    return json(result);
  } catch (err) {
    console.error("privacy erase failed", err instanceof Error ? err.message : "error");
    return json({ ok: false, code: "ERASE_FAILED", error: "The erasure did not finish. Nothing was marked complete; try again." }, 500);
  }
}

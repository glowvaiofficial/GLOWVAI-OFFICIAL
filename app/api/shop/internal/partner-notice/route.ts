import { NextRequest } from "next/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { db, json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { parsePartnerNotice } from "@/lib/shop/partnerNotice";
import { sendPartnerNotice } from "@/lib/shop/partnerNoticeSend";

export const dynamic = "force-dynamic";

// Server-to-server only: the GlowVai admin console tells a store or a rider about their own account (application, support,
// requests, issues). Signed with INTERNAL_API_SECRET. The words come from lib/shop/partnerNotice.ts; the caller sends only
// who, which message and a key. Each (role, id, type, key) is sent once. Body: { role, id, type, key }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-partner-notice", 60);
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
  const parsed = parsePartnerNotice(body);
  if (!parsed.ok) return json({ ok: false, code: "BAD_REQUEST", error: parsed.error }, 400);

  deferAfterResponse(() => sendPartnerNotice(db(), parsed.value));
  return json({ ok: true });
}

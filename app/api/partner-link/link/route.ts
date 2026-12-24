import { NextRequest } from "next/server";
import { adminAuth, checkShared, clientIp, json } from "@/lib/shop/server";
import { bearerOf } from "@/lib/rider/identity";
import { E164_IN, decideLink, partnerRole } from "@/lib/partnerLink/rules";
import { hasApplication, linkedPartnerUid, saveLink } from "@/lib/partnerLink/store";

export const dynamic = "force-dynamic";

const busy = (retryAfterSeconds: number) => {
  const res = json({ ok: false, error: "TOO_MANY_REQUESTS", retryAfterSeconds }, 429);
  res.headers.set("Retry-After", String(retryAfterSeconds));
  return res;
};

// Connects the signed-in vendor's or rider's email account to a phone number, so signing in by that number later opens
// the same account. Body: { role, sessionInfo, code }: the verification id Firebase gave the app when it sent the SMS and
// the 6-digit code the person typed. The code is checked by Firebase itself (the same check the phone sign-in does), so only
// someone who holds the SIM can link a number. Another account that already holds the number is never overwritten.
export async function POST(req: NextRequest) {
  const ip = await checkShared({ key: `partner-link-ip:${clientIp(req)}`, max: 20, windowMs: 3_600_000 });
  if (!ip.allowed) return busy(ip.retryAfterSeconds);

  const token = bearerOf(req.headers.get("authorization"));
  if (!token || token.length > 4096) return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token);
  } catch {
    return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  }
  const provider = decoded.firebase?.sign_in_provider;
  const linked = provider === "custom" && (decoded as { linkedVia?: unknown }).linkedVia === "phone";
  if (!linked && (provider !== "password" || !decoded.email)) return json({ ok: false, error: "NOT_AN_EMAIL_ACCOUNT" }, 403);

  const user = await checkShared({ key: `partner-link-user:${decoded.uid}`, max: 10, windowMs: 3_600_000 });
  if (!user.allowed) return busy(user.retryAfterSeconds);

  const body = (await req.json().catch(() => null)) as { role?: unknown; sessionInfo?: unknown; code?: unknown } | null;
  const role = partnerRole(body?.role);
  const sessionInfo = typeof body?.sessionInfo === "string" ? body.sessionInfo.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!role) return json({ ok: false, error: "INVALID_ROLE" }, 400);
  if (!sessionInfo || sessionInfo.length > 4096) return json({ ok: false, error: "INVALID_SESSION" }, 400);
  if (!/^\d{6}$/.test(code)) return json({ ok: false, error: "INVALID_CODE" }, 400);

  if (!(await hasApplication(role, decoded.uid))) return json({ ok: false, error: "NOT_A_PARTNER" }, 403);

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!apiKey) return json({ ok: false, error: "NOT_CONFIGURED" }, 503);
  let verified: { localId?: string; phoneNumber?: string };
  try {
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionInfo, code }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { localId?: string; phoneNumber?: string; error?: { message?: string } };
    if (!res.ok) {
      const msg = data.error?.message ?? "";
      if (msg.startsWith("INVALID_CODE") || msg.startsWith("INVALID_SESSION_INFO")) return json({ ok: false, error: "CODE_WRONG" }, 400);
      if (msg.startsWith("SESSION_EXPIRED") || msg.startsWith("CODE_EXPIRED")) return json({ ok: false, error: "CODE_EXPIRED" }, 400);
      if (msg.startsWith("TOO_MANY_ATTEMPTS")) return busy(60);
      console.warn(`[partner-link] phone check refused (${msg.slice(0, 40)})`);
      return json({ ok: false, error: "PHONE_CHECK_FAILED" }, 502);
    }
    verified = data;
  } catch {
    return json({ ok: false, error: "PHONE_CHECK_FAILED" }, 502);
  }
  const phone = verified.phoneNumber ?? "";
  if (!E164_IN.test(phone) || !verified.localId) return json({ ok: false, error: "PHONE_CHECK_FAILED" }, 502);

  const decision = decideLink(await linkedPartnerUid(role, phone), decoded.uid);
  if (decision.kind === "taken") return json({ ok: false, error: "PHONE_LINKED_ELSEWHERE" }, 409);
  if (decision.kind === "link") await saveLink(role, phone, decoded.uid, verified.localId);
  return json({ ok: true, linked: true, phoneLast4: phone.slice(-4) });
}

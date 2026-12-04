import { NextRequest } from "next/server";
import { adminAuth, checkShared, clientIp, json } from "@/lib/shop/server";
import { OTP_LIMITS, maskPhone, normalisePhone } from "@/lib/otp/rules";
import { checkOtpCode } from "@/lib/otp/check";
import { otpCode } from "@/lib/shop/account/rules";

export const dynamic = "force-dynamic";

// Checks the SMS code and returns a Firebase custom token for the phone's account (existing uid reused).
export async function POST(req: NextRequest) {
  const secret = process.env.OTP_HMAC_SECRET?.trim();
  if (!secret) return json({ ok: false, error: "OTP_NOT_CONFIGURED" }, 503);

  const ipL = await checkShared({ key: `otp-verify-ip-h:${clientIp(req)}`, ...OTP_LIMITS.verifyIpPerHour });
  if (!ipL.allowed) {
    const res = json({ ok: false, error: "TOO_MANY_REQUESTS", retryAfterSeconds: ipL.retryAfterSeconds }, 429);
    res.headers.set("Retry-After", String(ipL.retryAfterSeconds));
    return res;
  }

  const body = (await req.json().catch(() => null)) as { phone?: unknown; code?: unknown } | null;
  const phone = normalisePhone(body?.phone);
  const code = otpCode(body?.code);
  if (!phone) return json({ ok: false, error: "INVALID_PHONE" }, 400);
  if (!code) return json({ ok: false, error: "INVALID_CODE" }, 400);

  const outcome = await checkOtpCode(phone, code, secret);

  switch (outcome.kind) {
    case "missing":
    case "expired":
      return json({ ok: false, error: "CODE_EXPIRED" }, 400);
    case "locked":
      return json({ ok: false, error: "TOO_MANY_ATTEMPTS" }, 429);
    case "wrong":
      return json({ ok: false, error: "CODE_WRONG", attemptsLeft: outcome.attemptsLeft }, 400);
  }

  try {
    const auth = adminAuth();
    let uid: string;
    try {
      uid = (await auth.getUserByPhoneNumber(phone)).uid;
    } catch (err) {
      if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
      uid = (await auth.createUser({ phoneNumber: phone })).uid;
    }
    return json({ ok: true, customToken: await auth.createCustomToken(uid, { otpPhone: phone, otpVia: "httpsms" }) });
  } catch {
    console.warn(`[otp] token issue failed for ${maskPhone(phone)}`);
    return json({ ok: false, error: "SIGN_IN_FAILED" }, 500);
  }
}

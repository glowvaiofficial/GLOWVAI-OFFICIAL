import { NextRequest } from "next/server";
import { adminAuth, checkShared, clientIp, json } from "@/lib/shop/server";
import { OTP_LIMITS, freshPhoneProof } from "@/lib/otp/rules";

export const dynamic = "force-dynamic";

const limited = (seconds: number) => {
  const res = json({ ok: false, error: "TOO_MANY_REQUESTS", retryAfterSeconds: seconds }, 429);
  res.headers.set("Retry-After", String(seconds));
  return res;
};

// Android sometimes confirms a number without sending an SMS, so there is no code to type. The phone's own Firebase SDK is then
// signed in, but the rest of the app is not. The app sends that fresh ID token here and gets a custom token for the SAME account.
// Nothing here logs the number or a token.
export async function POST(req: NextRequest) {
  const ipL = await checkShared({ key: `phone-session-ip-h:${clientIp(req)}`, ...OTP_LIMITS.phoneSessionIpPerHour });
  if (!ipL.allowed) return limited(ipL.retryAfterSeconds);

  const body = (await req.json().catch(() => null)) as { phoneIdToken?: unknown } | null;
  const idToken = typeof body?.phoneIdToken === "string" ? body.phoneIdToken.trim() : "";
  if (!idToken || idToken.length > 4096) return json({ ok: false, error: "UNAUTHENTICATED" }, 401);

  const auth = adminAuth();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken, true); // also refuses a revoked or disabled account
  } catch {
    return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  }
  const phone = freshPhoneProof(decoded, Date.now());
  if (!phone) return json({ ok: false, error: "NOT_A_FRESH_PHONE_SIGN_IN" }, 403);

  const userL = await checkShared({ key: `phone-session-user-h:${decoded.uid}`, ...OTP_LIMITS.phoneSessionUserPerHour });
  if (!userL.allowed) return limited(userL.retryAfterSeconds);

  try {
    // The same claims as the SMS code route: the account gates accept a custom token only with them.
    return json({ ok: true, customToken: await auth.createCustomToken(decoded.uid, { otpPhone: phone, otpVia: "httpsms" }) });
  } catch {
    console.warn("[otp] phone session token issue failed");
    return json({ ok: false, error: "SIGN_IN_FAILED" }, 500);
  }
}

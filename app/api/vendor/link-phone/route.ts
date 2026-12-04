import { adminAuth } from "@/lib/shop/server";
import { checkOtpCode } from "@/lib/otp/check";
import { normalisePhone } from "@/lib/otp/rules";
import { otpCode } from "@/lib/shop/account/rules";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perHour, perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";

export const dynamic = "force-dynamic";

// Attaches a phone number to the signed-in vendor's own Firebase account, so the same store opens with that number on
// the app and on the site. Body: { phone, code }; the code comes from POST /api/auth/otp/request (the shop's SMS route,
// which has its own per-IP, per-phone and daily limits). The code is checked and burned here with the same attempt limits.
// Refused with PHONE_IN_USE when another Firebase account already has that number (never silently merged).
// Returns { linked: true, phone }. The app then refreshes its ID token (getIdToken(true)) to see the number.
export const POST = vendorRoute({ route: "link-phone", ip: perMinute(10), user: perHour(10), allowUnverified: true, shared: true }, async ({ req, me }) => {
  const secret = process.env.OTP_HMAC_SECRET?.trim();
  if (!secret) throw new VendorError("OTP_NOT_CONFIGURED", 503);
  const body = (await readJson(req)) as { phone?: unknown; code?: unknown } | null;
  const phone = normalisePhone(body?.phone);
  const code = otpCode(body?.code);
  if (!phone) throw invalid("Enter a valid 10-digit Indian mobile number.", { field: "phone" });
  if (!code) throw invalid("Enter the 6-digit code from the SMS.", { field: "code" });
  if (me.phone === phone) return { linked: true, phone };

  const outcome = await checkOtpCode(phone, code, secret);
  if (outcome.kind === "missing" || outcome.kind === "expired") throw new VendorError("CODE_EXPIRED", 400);
  if (outcome.kind === "locked") throw new VendorError("RATE_LIMITED", 429);
  if (outcome.kind === "wrong") throw new VendorError("CODE_WRONG", 400, undefined, { attemptsLeft: outcome.attemptsLeft });

  const auth = adminAuth();
  try {
    const other = await auth.getUserByPhoneNumber(phone);
    if (other.uid !== me.uid) throw new VendorError("PHONE_IN_USE", 409);
  } catch (err) {
    if (err instanceof VendorError) throw err;
    if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
  }
  try {
    await auth.updateUser(me.uid, { phoneNumber: phone });
  } catch (err) {
    if ((err as { code?: string }).code === "auth/phone-number-already-exists") throw new VendorError("PHONE_IN_USE", 409);
    throw err;
  }
  return { linked: true, phone };
});

export const OPTIONS = preflight;

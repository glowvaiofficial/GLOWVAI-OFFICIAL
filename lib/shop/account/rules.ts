// Pure rules for the phone account: Indian mobile numbers in E.164, the 6-digit code, the account record the GlowVai
// admin panel reads (users/{uid}), the create-or-keep decision, and the checks on the ID token. No server imports, so
// the browser sign-in screens and the node tests use the same rules as the route.

// ---- Phone and code -----------------------------------------------------------------------------------------------

export const INDIA_DIAL_CODE = "+91";
const MOBILE_PATTERN = /^[6-9]\d{9}$/;

// The 10-digit national number from what a person typed, or null. Accepts "98765 43210", "+91 98765 43210",
// "0 98765 43210" and "919876543210". Anything else (other countries, 9 or 11 digits, numbers starting 0-5) is refused.
export function indianNationalNumber(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  let digits: string;
  if (trimmed.startsWith("+")) {
    digits = trimmed.slice(1).replace(/\D/g, "");
    if (!digits.startsWith("91")) return null;
    digits = digits.slice(2);
  } else {
    digits = trimmed.replace(/\D/g, "");
    if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
    else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  }
  return MOBILE_PATTERN.test(digits) ? digits : null;
}

// The E.164 form (+91XXXXXXXXXX) of an Indian mobile number as typed, or null.
export function indianE164(input: unknown): string | null {
  const national = indianNationalNumber(input);
  return national ? `${INDIA_DIAL_CODE}${national}` : null;
}

export const OTP_LENGTH = 6;

// The 6-digit SMS code, spaces allowed, or null.
export function otpCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/\s/g, "");
  return new RegExp(`^\\d{${OTP_LENGTH}}$`).test(digits) ? digits : null;
}

// ---- Account record -----------------------------------------------------------------------------------------------

export const ACCOUNT_LIMITS = { perIpPerHour: 10, perUidPerHour: 5, windowMs: 60 * 60 * 1000 } as const;

// The record written the first time a phone account is seen. Only the fields the admin Customers list reads, plus the
// shop's own role and source. No name, email or address: sign-up asks for the phone number alone.
export interface AccountRecord {
  uid: string;
  phone: string;
  phoneVerified: true;
  source: "web_shop" | "customer_app";
  createdAt: number;
  lastActiveAt: number;
  role: "customer";
  onboardingCompleted: false;
  consents: { marketing: false; analytics: false };
  consentTimestamp: number;
}

export function accountRecord(uid: string, phoneE164: string, now: number, source: "web_shop" | "customer_app" = "web_shop"): AccountRecord {
  return {
    uid,
    phone: phoneE164,
    phoneVerified: true,
    source,
    createdAt: now,
    lastActiveAt: now,
    role: "customer",
    onboardingCompleted: false,
    consents: { marketing: false, analytics: false },
    consentTimestamp: now,
  };
}

export type AccountWritePlan =
  | { kind: "create"; record: AccountRecord }
  | { kind: "existing"; update: Record<string, unknown> };

// The 10-digit national number of a stored phone ("+919876543210", "919876543210" or "9876543210"), or "".
export function nationalPhone(stored: unknown): string {
  return indianNationalNumber(typeof stored === "string" ? stored : "") ?? "";
}

// The phone as it is stored: +91XXXXXXXXXX for a valid Indian mobile (what sign-in writes), else the text as given.
export function storedPhone(input: string): string {
  return indianE164(input) ?? input;
}

// A consent date from either field name. marketingAt/analyticsAt are written by the profile route and the app;
// marketingUpdatedAt/analyticsUpdatedAt by the privacy centre. The newer of the two counts.
export function consentDate(a: unknown, b: unknown): number | null {
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const dates = [a, b].filter(ok);
  return dates.length ? Math.max(...dates) : null;
}

// An account that exists is never overwritten: its last activity moves, and fields the sign-up record should hold but the
// document lacks are filled in. A document can exist before sign-up finishes (the language route, an order or a
// notification setting writes users/{uid} with merge), and without this backfill it would stay without a verified phone,
// a source and a joined date for good. Values already present are kept, except a phone that is not yet verified, which
// is replaced by the verified number from the token, and a verified bare 10-digit number, which is rewritten to E.164.
export function planAccountWrite(existing: Record<string, unknown> | undefined, uid: string, phoneE164: string, now: number, source: "web_shop" | "customer_app" = "web_shop"): AccountWritePlan {
  if (!existing) return { kind: "create", record: accountRecord(uid, phoneE164, now, source) };
  const update: Record<string, unknown> = { lastActiveAt: now };
  const fresh = accountRecord(uid, phoneE164, now, source);
  const blank = (v: unknown) => v === undefined || v === null || v === "";
  if (existing.uid !== uid) update.uid = uid;
  if (existing.phoneVerified !== true) {
    update.phone = phoneE164;
    update.phoneVerified = true;
  } else if (existing.phone !== phoneE164 && nationalPhone(existing.phone) === nationalPhone(phoneE164)) {
    update.phone = phoneE164;
  }
  if (blank(existing.source)) update.source = fresh.source;
  if (blank(existing.createdAt)) update.createdAt = now;
  if (blank(existing.role)) update.role = fresh.role;
  if (existing.onboardingCompleted === undefined) update.onboardingCompleted = false;
  if (existing.consents === null || typeof existing.consents !== "object") {
    update.consents = fresh.consents;
    update.consentTimestamp = now;
  }
  return { kind: "existing", update };
}

// A token from a phone sign-in of either kind. An anonymous, email or bare custom token is not a phone account.
export function isPhoneAccountClaims(claims: DecodedClaims): boolean {
  return claims.firebase?.sign_in_provider === "phone" || isHttpSmsToken(claims);
}

// The switch the shop screens use (NEXT_PUBLIC_REQUIRE_PHONE_SIGN_IN, on unless exactly "false"), read on the server so
// the routes enforce what the screens ask for.
export function phoneSignInRequired(value: string | undefined = process.env.NEXT_PUBLIC_REQUIRE_PHONE_SIGN_IN): boolean {
  return value !== "false";
}

// ---- ID token ------------------------------------------------------------------------------------------------------

export interface DecodedClaims {
  uid?: unknown;
  firebase?: { sign_in_provider?: unknown };
  phone_number?: unknown;
  // Developer claims set by /api/auth/otp/verify on a custom token (SMS OTP through httpSMS).
  otpVia?: unknown;
  otpPhone?: unknown;
}

export type PhoneTokenCheck =
  | { ok: true; uid: string; phone: string }
  | { ok: false; status: 403 | 400; error: string };

// A token from our own SMS OTP flow: provider "custom" AND the otpVia claim our server sets. A bare custom token never counts.
export function isHttpSmsToken(claims: DecodedClaims): boolean {
  return claims.firebase?.sign_in_provider === "custom" && claims.otpVia === "httpsms";
}

// Only a token from a phone sign-in (Firebase, or our httpSMS flow) creates an account, and the phone number comes from
// the verified token claim (phone_number, or otpPhone for the httpSMS flow).
export function phoneAccountClaims(claims: DecodedClaims): PhoneTokenCheck {
  const viaSms = isHttpSmsToken(claims);
  if (claims.firebase?.sign_in_provider !== "phone" && !viaSms) {
    return { ok: false, status: 403, error: "Sign in with your mobile number to create an account." };
  }
  const source = viaSms ? claims.otpPhone : claims.phone_number;
  const uid = typeof claims.uid === "string" ? claims.uid : "";
  if (!uid || uid.length > 128) return { ok: false, status: 403, error: "Sign in again to continue." };
  const phone = indianE164(source);
  if (!phone || phone !== source) {
    return { ok: false, status: 400, error: "Use an Indian mobile number to create an account." };
  }
  return { ok: true, uid, phone };
}

// ---- Profile phone -------------------------------------------------------------------------------------------------

// A verified number changes only through sign-in with the new number, so a profile save cannot clear the verification.
// Compares as 10-digit numbers: phone sign-in stores "+91XXXXXXXXXX" while the profile form sends "XXXXXXXXXX".
export function phoneChangeAllowed(verified: boolean, storedPhone: string, requestedPhone: string): boolean {
  return !verified || tenDigits(storedPhone) === tenDigits(requestedPhone);
}

function tenDigits(v: string): string {
  const digits = v.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : v;
}

// A request body may repeat the phone number (the mobile app sends it). When it does, it must be the verified claim's
// number; the claim is always the source of truth.
export function bodyPhoneMatches(body: unknown, verifiedPhone: string): boolean {
  const phone = body !== null && typeof body === "object" ? (body as { phone?: unknown }).phone : undefined;
  if (phone === undefined) return true;
  return indianE164(phone) === verifiedPhone;
}

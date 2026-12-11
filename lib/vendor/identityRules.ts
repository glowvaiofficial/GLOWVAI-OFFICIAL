// Which Firebase sign-ins count as a vendor account, decided from the decoded ID token. Pure (no server imports), so it
// is tested as a table. One person = one Firebase uid = one vendor id (applicationIdFor(uid)), whichever way they sign in:
//   - email + password   (provider "password"; the email must be verified, as before)
//   - phone SMS code     (Firebase phone provider, or the shop's own OTP route, which signs in with a custom token)
// Anonymous shop customers, Google accounts and other providers are not vendor accounts.

export interface TokenClaims {
  uid: string;
  email?: string;
  email_verified?: boolean;
  phone_number?: string;
  otpPhone?: unknown;
  otpVia?: unknown;
  /** Set only by our own partner-link route when it signs a partner back into their email account after a phone check. */
  linkedVia?: unknown;
  firebase?: { sign_in_provider?: string };
}

export type IdentityCheck =
  | { ok: true; uid: string; email: string; emailVerified: boolean; phone: string; verified: boolean }
  | { ok: false; code: "NOT_A_VENDOR_ACCOUNT" };

const E164_IN = /^\+91[6-9]\d{9}$/;

/** The verified phone number on the token, or "". The custom-token claim counts only for the shop's own OTP sign-in. */
export function phoneOf(c: TokenClaims): string {
  const provider = c.firebase?.sign_in_provider;
  if (typeof c.phone_number === "string" && E164_IN.test(c.phone_number)) return c.phone_number;
  if (provider === "custom" && c.otpVia === "httpsms" && typeof c.otpPhone === "string" && E164_IN.test(c.otpPhone)) return c.otpPhone;
  return "";
}

export function checkVendorToken(c: TokenClaims): IdentityCheck {
  const provider = c.firebase?.sign_in_provider;
  const phone = phoneOf(c);
  // A custom token carrying linkedVia "phone" is minted only by /api/partner-link/session for an account that proved its phone
  // number by SMS; it is the same person as the email account it points to.
  const linkedUser = provider === "custom" && c.linkedVia === "phone" && !!c.email;
  const passwordUser = (provider === "password" && !!c.email) || linkedUser;
  const phoneUser = (provider === "phone" || provider === "custom") && !!phone;
  if (!passwordUser && !phoneUser) return { ok: false, code: "NOT_A_VENDOR_ACCOUNT" };
  const emailVerified = c.email_verified === true && !!c.email;
  // A phone that passed the SMS check is as good as a verified email.
  const verified = emailVerified || !!phone || linkedUser;
  return { ok: true, uid: c.uid, email: (c.email ?? "").toLowerCase(), emailVerified, phone, verified };
}

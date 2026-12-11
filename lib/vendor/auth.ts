// Who is calling the vendor API: a Firebase Auth account (email + password, or phone SMS code), from the ID token in the
// Authorization header. The Firebase uid is the vendor id on the app and on the site. Revoked tokens are refused.
// Anonymous shop customers and Google accounts are not vendor accounts (rules: identityRules.ts).
import { markRevocationChecked, needsRevocationCheck } from "@/lib/shop/revocationCache";
import "server-only";
import { adminAuth } from "@/lib/shop/server";
import { VendorError } from "./errors";
import { applicationIdFor } from "./state";
import { checkVendorToken } from "./identityRules";
import { isTokenProblem } from "./tokenCodes";

export interface VendorIdentity {
  uid: string;
  /** Empty for a phone-only account. */
  email: string;
  /** E.164 number, empty for an email-only account. */
  phone: string;
  emailVerified: boolean;
  /** Email verified, or a phone that passed the SMS check. Only verified accounts may use the API. */
  verified: boolean;
  applicationId: string;
}

export async function vendorIdentity(authorization: string | null, opts: { allowUnverified?: boolean } = {}): Promise<VendorIdentity> {
  const header = authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  // Firebase ID tokens are ~1 KB; refuse anything absurd before verifying.
  if (!token || token.length > 4096) throw new VendorError("UNAUTHENTICATED", 401);
  // Outside the try: a server misconfiguration (no service account) is a 500, not "sign in again".
  const auth = adminAuth();
  let decoded: Awaited<ReturnType<typeof auth.verifyIdToken>>;
  try {
    const full = needsRevocationCheck(token);
    decoded = await auth.verifyIdToken(token, full);
    if (full) markRevocationChecked(token);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    if (isTokenProblem(code)) throw new VendorError("UNAUTHENTICATED", 401);
    // The revocation check reads the account from Firebase Auth, which needs the server's service account to be allowed to read
    // users. If it is not (or Auth is briefly unavailable) the check itself fails; that is not the vendor's fault, so fall back to
    // verifying the token's signature and expiry only (the same check the shop customer API uses) and log it for us.
    console.error("[vendor-api] revocation check unavailable, verifying the token without it", code);
    try {
      decoded = await auth.verifyIdToken(token);
    } catch {
      throw new VendorError("UNAUTHENTICATED", 401);
    }
  }
  const checked = checkVendorToken(decoded as unknown as Parameters<typeof checkVendorToken>[0]);
  if (!checked.ok) throw new VendorError(checked.code, 403);
  if (!checked.verified && !opts.allowUnverified) throw new VendorError("EMAIL_NOT_VERIFIED", 403);
  return { uid: checked.uid, email: checked.email, phone: checked.phone, emailVerified: checked.emailVerified, verified: checked.verified, applicationId: applicationIdFor(checked.uid) };
}

// Who is calling the rider API with a Firebase account: the ID token in the Authorization header (email + password account,
// same model as the vendor portal). Revoked tokens are refused; if the revocation check itself is unavailable the token's
// signature and expiry are still verified (the same fallback as lib/vendor/auth.ts).
import "server-only";
import { adminAuth } from "@/lib/shop/server";
import { isTokenProblem } from "@/lib/vendor/tokenCodes";
import { applicationIdFor } from "./application";
import { RiderError } from "./errors";

export interface RiderIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
  applicationId: string;
}

export const bearerOf = (authorization: string | null): string => {
  const header = authorization ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
};

export async function riderIdentity(authorization: string | null, opts: { allowUnverified?: boolean } = {}): Promise<RiderIdentity> {
  const token = bearerOf(authorization);
  if (!token || token.length > 4096) throw new RiderError("UNAUTHENTICATED", 401, "Sign in to continue.");
  const auth = adminAuth();
  let decoded: Awaited<ReturnType<typeof auth.verifyIdToken>>;
  try {
    decoded = await auth.verifyIdToken(token, true);
  } catch (err) {
    const code = (err as { code?: string })?.code ?? "";
    if (isTokenProblem(code)) throw new RiderError("UNAUTHENTICATED", 401, "Your session has ended. Please sign in again.");
    console.error("[rider-api] revocation check unavailable, verifying the token without it", code);
    try {
      decoded = await auth.verifyIdToken(token);
    } catch {
      throw new RiderError("UNAUTHENTICATED", 401, "Your session has ended. Please sign in again.");
    }
  }
  if (decoded.firebase?.sign_in_provider !== "password" || !decoded.email) {
    throw new RiderError("NOT_A_RIDER_ACCOUNT", 403, "This is not a GlowVai delivery account. Sign in with your rider email and password.");
  }
  const emailVerified = decoded.email_verified === true;
  if (!emailVerified && !opts.allowUnverified) throw new RiderError("EMAIL_NOT_VERIFIED", 403, "Verify your email address first, then try again.");
  return { uid: decoded.uid, email: decoded.email.toLowerCase(), emailVerified, applicationId: applicationIdFor(decoded.uid) };
}

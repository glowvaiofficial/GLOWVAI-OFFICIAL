// Checks and consumes an SMS sign-in code (single use). Shared by /api/auth/otp/verify (sign in) and
// /api/vendor/link-phone (attach a phone to a signed-in vendor), so both apply the same attempt limits.
import "server-only";
import { db } from "@/lib/shop/server";
import { OTP_COLLECTION, codeHash, judgeAttempt, phoneHash, type Challenge } from "./rules";

export type OtpOutcome = ReturnType<typeof judgeAttempt>;

export async function checkOtpCode(phone: string, code: string, secret: string): Promise<OtpOutcome> {
  const ref = db().collection(OTP_COLLECTION).doc(phoneHash(phone, secret));
  const candidate = codeHash(phone, code, secret);
  return db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const stored = snap.exists ? (snap.data() as Challenge) : undefined;
    const out = judgeAttempt(stored, candidate, Date.now());
    if (out.kind === "ok" || out.kind === "expired") tx.delete(ref); // single use; expired is cleaned up
    else if (out.kind === "wrong" && stored) tx.update(ref, { attempts: stored.attempts + 1 });
    return out;
  });
}

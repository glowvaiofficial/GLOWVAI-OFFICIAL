// Phone sign-in and phone linking for the vendor page (Firebase project glowvai-38bde, the same one the vendor app uses).
// Same two modes as the customer shop (glowvai-app/features/auth/phoneSignIn.ts):
//   - NEXT_PUBLIC_OTP_PROVIDER=httpsms: our server sends the SMS (/api/auth/otp/request) and checks the code
//     (/api/auth/otp/verify, which returns a Firebase custom token for the phone's account).
//   - otherwise: Firebase's own phone auth with an invisible reCAPTCHA.
// The pending code lives in memory only (never in storage or a URL). Nothing here logs the number or the code.

import {
  RecaptchaVerifier,
  linkWithPhoneNumber,
  signInWithCustomToken,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from "firebase/auth";
import { vendorAuth } from "./firebase";
import { vendorFetch } from "./api";
import { isVendorApiError } from "./errors";
import { needsNewCode, sendErrorMessage, verifyErrorMessage } from "../../glowvai-app/features/auth/phoneAuthRules";

export const VENDOR_RECAPTCHA_ID = "glowvai-vendor-recaptcha";

export const useHttpSms = (): boolean => process.env.NEXT_PUBLIC_OTP_PROVIDER === "httpsms";

type Mode = "signin" | "link";
interface Pending {
  e164: string;
  mode: Mode;
  confirmation: ConfirmationResult | null; // null in httpSMS mode
}
export type PhoneResult = { ok: true } | { ok: false; error: string; restart?: boolean };

const SERVER_CODES: Record<string, string> = {
  INVALID_PHONE: "auth/invalid-phone-number",
  INVALID_CODE: "auth/invalid-verification-code",
  CODE_WRONG: "auth/invalid-verification-code",
  CODE_EXPIRED: "auth/code-expired",
  TOO_MANY_ATTEMPTS: "auth/too-many-requests",
  TOO_MANY_REQUESTS: "auth/too-many-requests",
  COOLDOWN: "auth/too-many-requests",
  DAILY_LIMIT: "auth/quota-exceeded",
  OTP_NOT_CONFIGURED: "auth/operation-not-allowed",
};

let verifier: RecaptchaVerifier | null = null;
let pending: Pending | null = null;

const codeOf = (err: unknown): string | undefined => {
  const c = (err as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : undefined;
};

function resetVerifier(): void {
  try {
    verifier?.clear();
  } catch {
    // Already cleared or removed from the page.
  }
  verifier = null;
}

async function callOtp(path: "request" | "verify", body: Record<string, string>): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; code: string }> {
  try {
    const res = await fetch(`/api/auth/otp/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && data.ok === true) return { ok: true, data };
    return { ok: false, code: SERVER_CODES[typeof data.error === "string" ? data.error : ""] ?? "otp/failed" };
  } catch {
    return { ok: false, code: "auth/network-request-failed" };
  }
}

/** Sends the SMS code to an E.164 number (+91XXXXXXXXXX). mode "link" attaches the number to the signed-in vendor. */
export async function sendVendorPhoneCode(e164: string, mode: Mode): Promise<PhoneResult> {
  if (useHttpSms()) {
    const sent = await callOtp("request", { phone: e164 });
    if (!sent.ok) {
      pending = null;
      return { ok: false, error: sendErrorMessage(sent.code) };
    }
    pending = { e164, mode, confirmation: null };
    return { ok: true };
  }
  try {
    const auth = vendorAuth();
    if (!verifier) verifier = new RecaptchaVerifier(auth, VENDOR_RECAPTCHA_ID, { size: "invisible" });
    let confirmation: ConfirmationResult;
    if (mode === "link") {
      const user = auth.currentUser;
      if (!user) return { ok: false, error: "Your session has ended. Please sign in again." };
      confirmation = await linkWithPhoneNumber(user, e164, verifier);
    } else {
      confirmation = await signInWithPhoneNumber(auth, e164, verifier);
    }
    pending = { e164, mode, confirmation };
    return { ok: true };
  } catch (err) {
    resetVerifier();
    pending = null;
    return { ok: false, error: sendErrorMessage(codeOf(err)) };
  }
}

/** Checks the 6-digit code. Sign-in mode signs the phone account in; link mode attaches the number to this vendor. */
export async function confirmVendorPhoneCode(code: string): Promise<PhoneResult> {
  if (!pending) return { ok: false, error: "Request a new code to continue.", restart: true };
  const p = pending;
  try {
    if (!p.confirmation) {
      if (p.mode === "link") {
        await vendorFetch("/link-phone", { method: "POST", body: { phone: p.e164, code } });
        await vendorAuth().currentUser?.getIdToken(true);
      } else {
        const checked = await callOtp("verify", { phone: p.e164, code });
        if (!checked.ok) {
          if (needsNewCode(checked.code)) pending = null;
          return { ok: false, error: verifyErrorMessage(checked.code), restart: needsNewCode(checked.code) };
        }
        await signInWithCustomToken(vendorAuth(), String(checked.data.customToken));
      }
    } else {
      await p.confirmation.confirm(code);
      if (p.mode === "link") await vendorAuth().currentUser?.getIdToken(true);
    }
    pending = null;
    return { ok: true };
  } catch (err) {
    if (isVendorApiError(err)) {
      if (err.code === "CODE_EXPIRED") pending = null;
      return { ok: false, error: err.message, restart: err.code === "CODE_EXPIRED" };
    }
    const issue = codeOf(err);
    if (issue === "auth/credential-already-in-use" || issue === "auth/account-exists-with-different-credential") {
      return { ok: false, error: "Another GlowVai account already uses this phone number. Sign in with that number instead, or contact GlowVai support to merge them." };
    }
    if (needsNewCode(issue)) pending = null;
    return { ok: false, error: verifyErrorMessage(issue), restart: needsNewCode(issue) };
  }
}

export const pendingVendorPhone = (): string | null => pending?.e164 ?? null;
export function cancelVendorPhone(): void {
  pending = null;
  resetVerifier();
}

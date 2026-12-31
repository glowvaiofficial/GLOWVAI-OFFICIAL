import { NextRequest } from "next/server";
import { adminAuth, checkShared, clientIp, json } from "@/lib/shop/server";
import { E164_IN, decideSession, partnerRole } from "@/lib/partnerLink/rules";
import { findAccountHint, linkedPartnerUid, registeredPartnerUid, saveLink } from "@/lib/partnerLink/store";

export const dynamic = "force-dynamic";

// Called by the vendor or rider app right after a phone sign-in. Body: { role, phoneIdToken }. When this number is linked to an
// email account, the reply carries a Firebase custom token for THAT account and the app signs in with it, so a person who signs
// in by phone lands in the account they already have. When it is not linked, the reply says whether an account with this contact
// number exists (masked email only) so the app can tell the person to sign in with email once and link the number.
export async function POST(req: NextRequest) {
  const ip = await checkShared({ key: `partner-session-ip:${clientIp(req)}`, max: 30, windowMs: 3_600_000 });
  if (!ip.allowed) {
    const res = json({ ok: false, error: "TOO_MANY_REQUESTS", retryAfterSeconds: ip.retryAfterSeconds }, 429);
    res.headers.set("Retry-After", String(ip.retryAfterSeconds));
    return res;
  }
  const body = (await req.json().catch(() => null)) as { role?: unknown; phoneIdToken?: unknown } | null;
  const role = partnerRole(body?.role);
  const idToken = typeof body?.phoneIdToken === "string" ? body.phoneIdToken.trim() : "";
  if (!role) return json({ ok: false, error: "INVALID_ROLE" }, 400);
  if (!idToken || idToken.length > 4096) return json({ ok: false, error: "UNAUTHENTICATED" }, 401);

  const auth = adminAuth();
  let decoded;
  try {
    decoded = await auth.verifyIdToken(idToken);
  } catch {
    return json({ ok: false, error: "UNAUTHENTICATED" }, 401);
  }
  const phone = typeof decoded.phone_number === "string" ? decoded.phone_number : "";
  if (decoded.firebase?.sign_in_provider !== "phone" || !E164_IN.test(phone)) return json({ ok: false, error: "NOT_A_PHONE_SIGN_IN" }, 403);

  const phoneUser = await checkShared({ key: `partner-session-user:${decoded.uid}`, max: 20, windowMs: 3_600_000 });
  if (!phoneUser.allowed) {
    const res = json({ ok: false, error: "TOO_MANY_REQUESTS", retryAfterSeconds: phoneUser.retryAfterSeconds }, 429);
    res.headers.set("Retry-After", String(phoneUser.retryAfterSeconds));
    return res;
  }

  let partnerUid = await linkedPartnerUid(role, phone);
  if (!partnerUid) {
    // The number given at sign-up opens that approved account, and is linked so the next sign-in is direct.
    const registered = await registeredPartnerUid(role, phone, decoded.uid);
    if (registered) {
      await saveLink(role, phone, registered, decoded.uid);
      partnerUid = registered;
    }
  }
  const decision = decideSession(partnerUid, decoded.uid);
  if (decision.kind === "switch") {
    const customToken = await auth.createCustomToken(decision.partnerUid, { linkedVia: "phone" });
    return json({ ok: true, linked: true, customToken });
  }
  const hint = await findAccountHint(role, phone, decoded.uid);
  return json({ ok: true, linked: false, ...(hint ? { existingAccount: hint } : {}) });
}

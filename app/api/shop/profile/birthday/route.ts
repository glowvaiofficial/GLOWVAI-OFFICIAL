import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount, tooMany } from "@/lib/shop/server";
import { recordActivity } from "@/lib/shop/activity";
import { birthdayDecision, birthdayFrom } from "@/lib/shop/settings/rules";

export const dynamic = "force-dynamic";

// The customer's birthday (users/{uid}.birthday, day and month). It can be set once: the app asks twice before it sends
// it, and a second, different day is refused here, so a birthday offer cannot be used on many days of the year.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "birthday-post", 20);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "birthday-post", 10);
  if (userLimited) return userLimited;
  if (tooMany(`birthday:${customer.uid}`, 10, 60 * 60 * 1000)) return json({ ok: false, error: "Too many tries. Try again later." }, 429);

  const birthday = birthdayFrom(await req.json().catch(() => null));
  if (!birthday) return json({ ok: false, error: "Choose a month and a day.", field: "birthday" }, 400);

  const ref = db().collection("users").doc(customer.uid);
  const now = Date.now();
  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    // Never creates a bare users document, which the admin would list as a blank customer.
    if (!snap.exists) return { kind: "missing" as const, saved: null };
    const stored = snap.get("birthday") as unknown;
    const kind = birthdayDecision(stored, birthday);
    if (kind === "save") tx.update(ref, { birthday, birthdaySetAt: now, updatedAt: now });
    return { kind, saved: birthdayFrom(stored) };
  });
  if (result.kind === "missing") return json({ ok: false, error: "Finish setting up your account first." }, 409);
  if (result.kind === "locked") return json({ ok: false, error: "Your birthday is already saved and cannot be changed.", code: "BIRTHDAY_SET", birthday: result.saved }, 409);
  if (result.kind === "save") await recordActivity(customer.uid, "birthday_added", now);
  return json({ ok: true, birthday });
}

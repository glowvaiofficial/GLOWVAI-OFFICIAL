import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, tooMany } from "@/lib/shop/server";
import { recordActivity } from "@/lib/shop/activity";
import { isLanguageCode } from "@/lib/shop/settings/rules";

export const dynamic = "force-dynamic";

// The customer's language for the shop (users/{uid}.language). Only the codes in LANGUAGE_CODES are accepted.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "language-post", 20);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "language-post", 30);
  if (userLimited) return userLimited;
  if (tooMany(`language:${customer.uid}`, 30, 60 * 60 * 1000)) return json({ ok: false, error: "Too many changes. Try again later." }, 429);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: "Invalid request." }, 400);
  if (!isLanguageCode(body.language)) return json({ ok: false, error: "Choose English, Hindi or Telugu.", field: "language" }, 400);

  const now = Date.now();
  // Saved only on an account that exists. An update on a missing document creates nothing (set + merge would leave a bare
  // users document, with no phone and no name, that the admin lists as a blank customer). A visitor who has not signed
  // up keeps the language on the device; the sign-in writes the account record.
  await db().collection("users").doc(customer.uid).update({ language: body.language, updatedAt: now }).catch((err: { code?: unknown }) => {
    if (err?.code !== 5 && err?.code !== "not-found") throw err;
  });
  await recordActivity(customer.uid, "language_changed", now);
  return json({ ok: true, language: body.language });
}

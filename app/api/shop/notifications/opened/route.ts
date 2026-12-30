import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, tooMany } from "@/lib/shop/server";
import { sanitiseLink } from "@/lib/shop/notifications/inbox";
import { noteOpened } from "@/lib/shop/nudges/opened";

export const dynamic = "force-dynamic";
const MAX_BODY = 1024;

// The app says that the customer tapped an automatic message or a broadcast: { linkKind, linkValue }. Kept: when, how often and
// the last product (users/{uid}.nudgeOpened), nothing else. Customers who open messages get one more a day (lib/shop/nudges).
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "notify-opened", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "notify-opened", 10);
  if (userLimited) return userLimited;
  if (tooMany(`notify-opened-day:${customer.uid}`, 40, 24 * 60 * 60 * 1000)) return json({ ok: false, error: "Too many requests." }, 429);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ ok: false, error: "Request body is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  const link = sanitiseLink({ kind: body.linkKind, value: body.linkValue });
  await noteOpened(db(), customer.uid, link?.kind === "product" ? link.value : null, Date.now());
  return json({ ok: true });
}

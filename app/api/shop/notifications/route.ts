import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { decodeCursor, pageLimit } from "@/lib/shop/notifications/policy";
import { parseCategory } from "@/lib/shop/notifications/inbox";
import { listInbox } from "@/lib/shop/notifyStore";

export const dynamic = "force-dynamic";

// The signed-in customer's in-app notifications, newest first (personal notifications and broadcasts merged): 30 per page, optional ?category=orders|offers|new|account, with ?cursor= from the previous page.
// Also returns the unread count for the header badge. Sixty requests a minute per customer.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "notify-get", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "notify-read", 60);
  if (userLimited) return userLimited;

  const params = req.nextUrl.searchParams;
  const cursor = params.get("cursor");
  if (cursor !== null && !decodeCursor(cursor)) return json({ ok: false, error: "That page is no longer available. Reload the list." }, 400);
  const rawCategory = params.get("category");
  const category = parseCategory(rawCategory);
  if (rawCategory && !category) return json({ ok: false, error: "Unknown category." }, 400);
  const page = await listInbox(customer.uid, pageLimit(params.get("limit")), cursor, category, Date.now());
  if (!page) return json({ ok: false, error: "That page is no longer available. Reload the list." }, 400);
  return json({ ok: true, notifications: page.items, nextCursor: page.nextCursor, unreadCount: page.unreadCount });
}

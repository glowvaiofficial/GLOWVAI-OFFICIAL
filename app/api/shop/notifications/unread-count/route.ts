import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { unreadTotal } from "@/lib/shop/notifyStore";

export const dynamic = "force-dynamic";

// The bell badge: just the unread number (personal notifications plus broadcasts not yet read). Cheap, so the clients
// call it on open, on app foreground and every 60 seconds while the centre is open. Sixty a minute per customer.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "notify-count", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "notify-count", 60);
  if (userLimited) return userLimited;
  return json({ ok: true, unreadCount: await unreadTotal(customer.uid, Date.now()) });
}

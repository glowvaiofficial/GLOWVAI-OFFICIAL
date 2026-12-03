import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { parseReadRequest } from "@/lib/shop/notifications/policy";
import { dismissInbox } from "@/lib/shop/notifyStore";

export const dynamic = "force-dynamic";

// Removes notifications from the customer's own list: { ids: [...] } (up to 100). A personal notification is deleted; a
// broadcast is marked dismissed for this customer only. Ids are looked up in the caller's own data, so someone else's
// notification is never touched. Sixty a minute per customer.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "notify-dismiss", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "notify-dismiss", 60);
  if (userLimited) return userLimited;
  const request = parseReadRequest(await req.json().catch(() => null));
  if (!request || !request.ids) return json({ ok: false, error: "Choose notifications to remove." }, 400);
  const removed = await dismissInbox(customer.uid, request.ids, Date.now());
  return json({ ok: true, removed });
}

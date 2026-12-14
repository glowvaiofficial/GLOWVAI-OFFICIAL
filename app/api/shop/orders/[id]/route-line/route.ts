import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser } from "@/lib/shop/server";
import { customerLiveTracking, TrackingNotFound } from "@/lib/shop/liveTracking";
import { ORDER_ID_RE } from "@/lib/rider/assignments";
import { routeBetween } from "@/lib/shop/routing";

export const dynamic = "force-dynamic";

// The driving route the customer's map draws: from the delivery partner to the store before pickup, to the customer's
// drop after pickup. Built from the same rounded points the tracking answer already shows (about 100 m), never exact
// coordinates. { route: null } when there is nothing to draw; `next` is the store-to-customer road before pickup; the app then keeps its straight line.
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "order-route", 300);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "order-route", 30);
  if (userLimited) return userLimited;
  const { id } = await context.params;
  if (!ORDER_ID_RE.test(id)) return json({ ok: false, error: "We could not find that order." }, 404);
  try {
    const t = await customerLiveTracking(customer.uid, id);
    const rider = t.map.rider;
    const toCustomer = t.stage !== null && t.stage >= 5;
    const target = toCustomer ? t.map.customer : t.map.store?.location ?? null;
    if (t.cancelled || t.stage === 9 || t.map.riderStale || !rider || !target) return json({ ok: true, route: null });
    const route = await routeBetween(rider, target);
    // Before pickup also send the store -> customer road, so the customer sees the whole trip as soon as a partner is
    // assigned. Both ends are fixed, so the server's 60 s cache answers it after the first lookup.
    const storeAt = t.map.store?.location ?? null;
    const next = !toCustomer && storeAt && t.map.customer ? await routeBetween(storeAt, t.map.customer) : null;
    return json({
      ok: true,
      route: route ? { leg: toCustomer ? "to_customer" : "to_store", ...route } : null,
      next: route && next ? { leg: "to_customer", ...next } : null,
    });
  } catch (err) {
    if (err instanceof TrackingNotFound) return json({ ok: false, error: "We could not find that order." }, 404);
    return json({ ok: true, route: null });
  }
}

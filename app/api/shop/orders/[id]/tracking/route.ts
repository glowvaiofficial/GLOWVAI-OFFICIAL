import { NextRequest } from "next/server";
import { customerFrom, json, limitByIp, limitByUser } from "@/lib/shop/server";
import { customerLiveTracking, notifyStageOnce, TrackingNotFound } from "@/lib/shop/liveTracking";
import { ORDER_ID_RE } from "@/lib/rider/assignments";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { db } from "@/lib/shop/server";
import { expireUnacceptedOrder } from "@/lib/shop/expireOrders";
import { ringWaitingOrder } from "@/lib/vendor/notify";

export const dynamic = "force-dynamic";

// The customer's own order: stage, copy, delay banner, estimate, and the map points (the rider's point is rounded to
// about 100 m and only while the order is out). Never the rider's exact coordinates, phone or any PII beyond a first name.
export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "order-tracking-live", 600);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "order-tracking-live", 60);
  if (userLimited) return userLimited;
  const { id } = await context.params;
  if (!ORDER_ID_RE.test(id)) return json({ ok: false, error: "We could not find that order." }, 404);
  const startedAt = Date.now();
  try {
    let tracking = await customerLiveTracking(customer.uid, id);
    // No store took it in time: close it now (cash on delivery), then show the customer what happened.
    if (tracking.phase === "no_store" && (await expireUnacceptedOrder(db(), id))) tracking = await customerLiveTracking(customer.uid, id);
    // The stage notification (a push) runs after the answer: the customer never waits for it.
    deferAfterResponse(() => notifyStageOnce(customer.uid, id, tracking.stage));
    // Still waiting for a store: ring the stores again when a repeat is due (also after the answer, throttled).
    if (tracking.phase === "confirming") deferAfterResponse(() => ringWaitingOrder(db(), id));
    const ms = Date.now() - startedAt;
    if (ms > 1500) console.info("[tracking] slow answer", ms, "ms stage", tracking.stage);
    return json({ ok: true, tracking });
  } catch (err) {
    if (err instanceof TrackingNotFound) return json({ ok: false, error: "We could not find that order." }, 404);
    // The failure is logged by type and a short message only (no order, user or address data).
    console.error("[tracking] failed after", Date.now() - startedAt, "ms:", (err as Error)?.name ?? "Error", String((err as Error)?.message ?? "").slice(0, 160));
    return json({ ok: false, error: "We could not load this order. Try again." }, 500);
  }
}

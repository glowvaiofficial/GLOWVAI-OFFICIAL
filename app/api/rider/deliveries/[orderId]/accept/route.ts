import { logOrderEvent } from "@/lib/shop/orderEventLogStore";
import { runAfter } from "@/lib/shop/timing";
import { notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { riderRoute } from "@/lib/rider/http";
import { checkOrderId } from "@/lib/rider/deliveries";
import { acceptJob } from "@/lib/rider/portal";
export const dynamic = "force-dynamic";

export const POST = riderRoute<{ orderId: string }>(
  { route: "accept", write: true, auth: true, ip: { max: 60, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 } },
  async ({ partner, params, body }) => {
    const orderId = checkOrderId(params.orderId);
    const out = await acceptJob(partner!, orderId);
    // The store is told a delivery partner is coming for the pickup (after the answer).
    await runAfter("store: rider coming", () => notifyStoreOfOrder(orderId, "rider_coming"));
    await logOrderEvent(orderId, "rider_assigned", "Delivery partner");
    return { body: out };
  },
);

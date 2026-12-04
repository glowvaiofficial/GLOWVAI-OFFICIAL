import { riderRoute } from "@/lib/rider/http";
import { listOffers } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

// Delivery offers addressed to this rider right now (rider-safe view: no customer name, phone or address). Also advances any
// ready order whose offer wave has run out. The app polls this every 5 to 10 seconds while online, and on a push.
export const GET = riderRoute(
  { route: "offers", write: false, auth: true, ip: { max: DISPATCH_LIMITS.offers.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.offers.partner, windowMs: 60_000 } },
  async ({ partner }) => ({ body: { offers: await listOffers(partner!), serverTime: Date.now() } }),
);

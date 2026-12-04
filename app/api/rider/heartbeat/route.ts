import { riderRoute } from "@/lib/rider/http";
import { heartbeat } from "@/lib/rider/dispatch/service";
import { DISPATCH_LIMITS } from "@/lib/rider/dispatch/logic";

export const dynamic = "force-dynamic";

// Sent about once a minute while online: { lat?, lng? }. Keeps the rider eligible for offers (seen within 3 minutes) and, with
// a position, ranks them nearest first. Only the last point is kept, rounded.
export const POST = riderRoute(
  { route: "heartbeat", write: true, auth: true, ip: { max: DISPATCH_LIMITS.heartbeat.ip, windowMs: 60_000 }, partner: { max: DISPATCH_LIMITS.heartbeat.partner, windowMs: 60_000 } },
  async ({ partner, body }) => ({ body: await heartbeat(partner!, body.lat, body.lng) }),
);

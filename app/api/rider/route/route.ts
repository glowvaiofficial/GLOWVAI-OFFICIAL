import { riderRoute } from "@/lib/rider/http";
import { RiderError } from "@/lib/rider/errors";
import { parsePoint, routeBetween } from "@/lib/shop/routing";

export const dynamic = "force-dynamic";

// The driving route for the rider's map between two points the app already holds (its own position, the store, the drop).
// Both points must be inside India. { route: null } when none: the app keeps its straight line.
export const GET = riderRoute({ route: "route", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 }, shared: true }, async ({ req }) => {
  const from = parsePoint(req.nextUrl.searchParams.get("from"));
  const to = parsePoint(req.nextUrl.searchParams.get("to"));
  if (!from || !to) throw new RiderError("INVALID_INPUT", 400, "Send from and to as lat,lng.");
  return { body: { route: await routeBetween(from, to) } };
});

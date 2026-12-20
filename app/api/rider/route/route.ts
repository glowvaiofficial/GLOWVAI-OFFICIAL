import { riderRoute } from "@/lib/rider/http";
import { RiderError } from "@/lib/rider/errors";
import { parsePoint, routeBetween, routesBetween } from "@/lib/shop/routing";

export const dynamic = "force-dynamic";

// The driving route for the rider's map between two points the app already holds (its own position, the store, the drop).
// Both points must be inside India. { route: null } when none: the app keeps its straight line.
// With alts=1 the answer also carries routes: up to 3 roads, fastest first (route is always the fastest).
export const GET = riderRoute({ route: "route", write: false, auth: true, ip: { max: 600, windowMs: 60_000 }, partner: { max: 30, windowMs: 60_000 }, shared: true }, async ({ req }) => {
  const from = parsePoint(req.nextUrl.searchParams.get("from"));
  const to = parsePoint(req.nextUrl.searchParams.get("to"));
  if (!from || !to) throw new RiderError("INVALID_INPUT", 400, "Send from and to as lat,lng.");
  if (req.nextUrl.searchParams.get("alts") === "1") {
    const routes = await routesBetween(from, to, { alternatives: true });
    return { body: { route: routes[0] ?? null, routes } };
  }
  return { body: { route: await routeBetween(from, to) } };
});

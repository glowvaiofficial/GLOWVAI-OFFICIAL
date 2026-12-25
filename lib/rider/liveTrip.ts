// liveTrips/{orderId}: the rider's last point for one order that is out for delivery, for that order's customer alone. The
// customer's app listens to this document, so the map moves as soon as the rider's phone reports, with no polling. It
// holds nothing else: no rider id, name or phone. Database rule (docs/LIVE-TRIPS-RULE.md): only the signed-in customer named in
// `uid` may read it, by id; nobody may list or write. Until that rule is published the app keeps polling as before.
type Doc = Record<string, unknown>;

export const LIVE_TRIPS = "liveTrips";

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** The document for one order, or null when the order has no customer to show it to. */
export function liveTripDoc(order: Doc, lat: number, lng: number, now: number, ttlMs: number): Doc | null {
  const uid = typeof order.userId === "string" ? order.userId : "";
  if (!uid) return null;
  return { uid, lat: round5(lat), lng: round5(lng), at: now, expiresAt: new Date(now + ttlMs) };
}

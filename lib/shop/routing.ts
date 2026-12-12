// Driving routes for the live map (customer, rider, store). One server-side call to the Google Routes API, answered
// from a short cache so many screens asking about the same trip cost one lookup. Never throws: no route means the
// screens keep the straight line and the distance estimate they always had.
import "server-only";
import { overLimit } from "./server";
import { cacheKey, isIndiaPoint, metersBetween, parseRoutesBody, type Point, type RouteResult } from "./routingRules";

export { parsePoint, type Point, type RouteResult } from "./routingRules";

const TTL_MS = 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; value: RouteResult | null }>();
const DAILY_CAP = 8000;
const SAME_SPOT_M = 30;

export async function routeBetween(from: Point, to: Point, now = Date.now()): Promise<RouteResult | null> {
  if (!isIndiaPoint(from) || !isIndiaPoint(to)) return null;
  if (metersBetween(from, to) < SAME_SPOT_M) return null;
  const key = cacheKey(from, to);
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) return null;
  // A daily ceiling on real lookups across all servers, so a bug or abuse cannot run up the bill.
  if (await overLimit("routes-lookups-day", DAILY_CAP, 86_400_000, true)) return null;
  let value: RouteResult | null = null;
  try {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline" },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
        destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
      }),
      signal: AbortSignal.timeout(4000),
    });
    value = res.ok ? parseRoutesBody(await res.json().catch(() => null)) : null;
  } catch {
    value = null;
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  // A failed lookup is remembered for the same minute too, so a broken key is not retried on every poll.
  cache.set(key, { at: now, value });
  return value;
}

/** A route already looked up (and still fresh) for these points, without making a new call. Null when there is none. */
export function cachedRoute(from: Point, to: Point, now = Date.now()): RouteResult | null {
  const hit = cache.get(cacheKey(from, to));
  return hit && now - hit.at < TTL_MS ? hit.value : null;
}

export function resetRouteCacheForTests(): void {
  cache.clear();
}

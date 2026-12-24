// Driving routes for the live map (customer, rider, store). One server-side call to the Google Routes API, answered
// from a short cache so many screens asking about the same trip cost one lookup. Never throws: no route means the
// screens keep the straight line and the distance estimate they always had.
import "server-only";
import { createBreaker } from "./breaker";
import { overLimit } from "./server";
import { altsCacheKey, cacheKey, isIndiaPoint, metersBetween, parseRoutesBody, parseRoutesBodyAll, type Point, type RouteResult } from "./routingRules";

export { parsePoint, type Point, type RouteResult } from "./routingRules";

const TTL_MS = 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { at: number; value: RouteResult | null }>();
const DAILY_CAP = 8000;
const SAME_SPOT_M = 15;
const breaker = createBreaker({ failures: 5, restMs: 30_000 });

export async function routeBetween(from: Point, to: Point, now = Date.now()): Promise<RouteResult | null> {
  if (!isIndiaPoint(from) || !isIndiaPoint(to)) return null;
  if (metersBetween(from, to) < SAME_SPOT_M) return null;
  const key = cacheKey(from, to);
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) {
    console.error("[route] no server key configured");
    return null;
  }
  // A daily ceiling on real lookups across all servers, so a bug or abuse cannot run up the bill.
  if (await overLimit("routes-lookups-day", DAILY_CAP, 86_400_000, true)) return null;
  if (!breaker.allows()) return null;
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
    if (res.ok) {
      breaker.ok();
      value = parseRoutesBody(await res.json().catch(() => null));
      if (!value) console.warn("[route] no usable route in the answer");
    } else {
      breaker.fail();
      // Only the status and Google's short reason are logged (never the key, the points or the order).
      const body = (await res.json().catch(() => null)) as { error?: { status?: unknown; message?: unknown } } | null;
      console.error("[route] lookup refused", res.status, String(body?.error?.status ?? "").slice(0, 40), String(body?.error?.message ?? "").slice(0, 80));
    }
  } catch (err) {
    breaker.fail();
    console.error("[route] lookup failed", (err as Error)?.name ?? "error");
    value = null;
  }
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  // A failed lookup is remembered for the same minute too, so a broken key is not retried on every poll.
  cache.set(key, { at: now, value });
  return value;
}

const altsCache = new Map<string, { at: number; value: RouteResult[] }>();

/** Up to 3 driving routes (fastest first) for the rider's route picker. [] when none. Same guards, cap and 60 s cache as routeBetween, under its own cache key. */
export async function routesBetween(from: Point, to: Point, opts: { alternatives: true }, now = Date.now()): Promise<RouteResult[]> {
  void opts;
  if (!isIndiaPoint(from) || !isIndiaPoint(to)) return [];
  if (metersBetween(from, to) < SAME_SPOT_M) return [];
  const key = altsCacheKey(from, to);
  const hit = altsCache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!apiKey) {
    console.error("[route] no server key configured");
    return [];
  }
  if (await overLimit("routes-lookups-day", DAILY_CAP, 86_400_000, true)) return [];
  if (!breaker.allows()) return [];
  let value: RouteResult[] = [];
  try {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline" },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
        destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
        computeAlternativeRoutes: true,
      }),
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      breaker.ok();
      value = parseRoutesBodyAll(await res.json().catch(() => null));
      if (!value.length) console.warn("[route] no usable route in the answer");
    } else {
      breaker.fail();
      const body = (await res.json().catch(() => null)) as { error?: { status?: unknown; message?: unknown } } | null;
      console.error("[route] lookup refused", res.status, String(body?.error?.status ?? "").slice(0, 40), String(body?.error?.message ?? "").slice(0, 80));
    }
  } catch (err) {
    breaker.fail();
    console.error("[route] lookup failed", (err as Error)?.name ?? "error");
    value = [];
  }
  if (altsCache.size >= MAX_ENTRIES) altsCache.delete(altsCache.keys().next().value as string);
  altsCache.set(key, { at: now, value });
  return value;
}

/** A route already looked up (and still fresh) for these points, without making a new call. Null when there is none. */
export function cachedRoute(from: Point, to: Point, now = Date.now()): RouteResult | null {
  const hit = cache.get(cacheKey(from, to));
  return hit && now - hit.at < TTL_MS ? hit.value : null;
}

export function resetRouteCacheForTests(): void {
  cache.clear();
  altsCache.clear();
  breaker.ok();
}

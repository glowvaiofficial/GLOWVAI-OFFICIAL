// Pure rules for driving routes (points, cache key, distance, Routes API answer). No server imports, so tests can run them.
export interface Point {
  lat: number;
  lng: number;
}
export interface RouteResult {
  /** Google encoded polyline (precision 5); the apps decode it. */
  polyline: string;
  distanceM: number;
  durationMin: number;
}

// A point is valid when it is inside India's bounding box (this shop delivers only there). Keeps the key from being used as a general router.
export const isIndiaPoint = (p: Point): boolean => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat >= 6 && p.lat <= 37.5 && p.lng >= 68 && p.lng <= 98;

/** "lat,lng" -> Point, or null. */
export function parsePoint(raw: unknown): Point | null {
  if (typeof raw !== "string") return null;
  const m = /^(-?\d{1,3}(?:\.\d{1,7})?),(-?\d{1,3}(?:\.\d{1,7})?)$/.exec(raw.trim());
  if (!m) return null;
  const p = { lat: Number(m[1]), lng: Number(m[2]) };
  return isIndiaPoint(p) ? p : null;
}

// About 110 m. Trips that start within the same cell share one answer.
const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const cacheKey = (from: Point, to: Point): string => `${round3(from.lat)},${round3(from.lng)}>${round3(to.lat)},${round3(to.lng)}`;

const rad = (d: number) => (d * Math.PI) / 180;
export function metersBetween(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(h));
}

/** Reads a Routes API answer. Null when it has no usable route. */
export function parseRoutesBody(body: unknown): RouteResult | null {
  const r = (body as { routes?: Array<{ duration?: string; distanceMeters?: number; polyline?: { encodedPolyline?: string } }> } | null)?.routes?.[0];
  const polyline = r?.polyline?.encodedPolyline;
  const seconds = Number(String(r?.duration ?? "").replace("s", ""));
  const distanceM = Number(r?.distanceMeters);
  if (!polyline || polyline.length < 4 || polyline.length > 20_000 || !Number.isFinite(seconds) || !Number.isFinite(distanceM)) return null;
  return { polyline, distanceM: Math.round(distanceM), durationMin: Math.max(1, Math.round(seconds / 60)) };
}


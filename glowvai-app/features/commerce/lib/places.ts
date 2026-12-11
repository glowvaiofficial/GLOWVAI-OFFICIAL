// Address lookups for the delivery pin. The browser never calls a map or geocoding service itself: it asks the shop's own
// routes with the customer session, and those ask Google.
//   GET /api/shop/places/reverse?lat&lng  -> { ok: true, place: Place | null }
//   GET /api/shop/places/search?q         -> { ok: true, places: Place[] }
import type { ApiResult } from '../../../core/services/customerSession';
import { parseServerPlace, type ServerPlace } from './placeRules';

export type Fetcher = <T>(path: string, init?: RequestInit) => Promise<ApiResult<T>>;

// The session module starts Firebase, so it is loaded on first use (and tests pass their own fetcher).
const apiFetch: Fetcher = async (path, init) => (await import('../../../core/services/customerSession')).apiFetch(path, init);

export interface PlaceResult {
  id: string;
  name: string;
  locality: string;
  latitude: number;
  longitude: number;
  pincode?: string;
  place: ServerPlace;
}

export const reversePath = (latitude: number, longitude: number): string =>
  `/api/shop/places/reverse?lat=${latitude.toFixed(6)}&lng=${longitude.toFixed(6)}`;
export const searchPath = (query: string): string => `/api/shop/places/search?q=${encodeURIComponent(query.trim().slice(0, 120))}`;

/** A server place as a list row. */
export function toResult(place: ServerPlace, index: number): PlaceResult {
  const name = [place.line1 || place.area || place.landmark, place.city].filter(Boolean).join(', ') || place.formatted;
  return { id: `place-${index}-${place.lat}-${place.lng}`, name, locality: place.formatted || name, latitude: place.lat, longitude: place.lng, pincode: place.pincode || undefined, place };
}

/** Places for typed text. Throws when the server could not search (the screen then shows its manual form). */
export const searchPlaces = async (query: string, limit = 8, signal?: AbortSignal, fetcher: Fetcher = apiFetch): Promise<PlaceResult[]> => {
  const res = await fetcher<{ places?: unknown }>(searchPath(query), { signal });
  if (!res.ok) throw new Error(res.error || 'search failed');
  const list = Array.isArray(res.data?.places) ? (res.data!.places as unknown[]) : [];
  return list
    .map(parseServerPlace)
    .filter((p): p is ServerPlace => p !== null)
    .slice(0, limit)
    .map(toResult);
};

/** The address at a point. Null when Google knows none there; throws when the server could not look it up. */
export const reversePlace = async (latitude: number, longitude: number, signal?: AbortSignal, fetcher: Fetcher = apiFetch): Promise<PlaceResult | null> => {
  const res = await fetcher<{ place?: unknown }>(reversePath(latitude, longitude), { signal });
  if (!res.ok) throw new Error(res.error || 'lookup failed');
  const place = parseServerPlace(res.data?.place);
  return place ? toResult(place, 0) : null;
};

// locationService answers with a fixed Vijayawada fallback when the browser gives no position.
// That is not the customer's location, so it is treated as "location unavailable" here.
const SERVICE_FALLBACK = { latitude: 16.5417, longitude: 80.6425 };

export interface DeviceSpot {
  latitude: number;
  longitude: number;
  address: string;
  pincode: string;
}

export const locateDevice = async (): Promise<DeviceSpot | null> => {
  const { getDeviceCurrentLocation } = await import('../../../core/services/locationService');
  const loc = await getDeviceCurrentLocation();
  if (loc.latitude === SERVICE_FALLBACK.latitude && loc.longitude === SERVICE_FALLBACK.longitude) return null;
  // Only the coordinates come from the device; the address text is looked up for them.
  const place = await reversePlace(loc.latitude, loc.longitude).catch(() => null);
  return { latitude: loc.latitude, longitude: loc.longitude, address: place?.locality || '', pincode: place?.pincode || '' };
};

// Pure helpers for the address lookups. Google's Geocoding API is the only map data source: the apps never call it
// themselves, they ask these routes. This file turns one Google result into the small, fixed shape the apps fill the
// address form from, and holds the checks that stop wrong or made-up addresses.

export interface Place {
  /** Street and house or premise, as one line ("MIG-II-145, MVP Sector 3"). */
  line1: string;
  /** The neighbourhood or sector. */
  area: string;
  /** A nearby named place the delivery partner can look for, or "". */
  landmark: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  /** Google's own one-line address, for showing under the pin. */
  formatted: string;
}

type Comp = { long_name?: string; short_name?: string; types?: string[] };
type GeoResult = { formatted_address?: string; address_components?: Comp[]; geometry?: { location?: { lat?: number; lng?: number } } };

const has = (c: Comp, t: string) => Array.isArray(c.types) && c.types.includes(t);
const name = (c: Comp | undefined) => (c?.long_name ?? "").trim();

/** India's bounding box; the same one the saved addresses use. */
export const inIndia = (lat: number, lng: number): boolean => lat >= 6 && lat <= 37.5 && lng >= 68 && lng <= 98;

export function placeFromGoogle(r: unknown): Place | null {
  const g = (r ?? {}) as GeoResult;
  const lat = Number(g.geometry?.location?.lat);
  const lng = Number(g.geometry?.location?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inIndia(lat, lng)) return null;
  const comps = Array.isArray(g.address_components) ? g.address_components : [];
  const first = (...types: string[]) => comps.find((c) => types.some((t) => has(c, t)));
  const pincode = name(first("postal_code")).replace(/\s+/g, "");
  const city = name(first("locality")) || name(first("administrative_area_level_3")) || name(first("administrative_area_level_2"));
  const premise = name(first("premise", "subpremise", "street_number"));
  const route = name(first("route"));
  const area = name(first("neighborhood")) || name(first("sublocality_level_1", "sublocality"));
  const poi = comps.find((c) => has(c, "point_of_interest") || has(c, "establishment") || has(c, "landmark"));
  const line1 = [premise, route].filter(Boolean).join(", ") || [premise, area].filter(Boolean).join(", ");
  return {
    line1,
    area,
    landmark: name(poi),
    city,
    state: name(first("administrative_area_level_1")),
    pincode: /^\d{6}$/.test(pincode) ? pincode : "",
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    formatted: (g.formatted_address ?? "").trim().slice(0, 240),
  };
}

/** Places from a Google response body, skipping results outside India, the first one first. */
export function placesFromGoogle(body: unknown, limit = 6): Place[] {
  const results = Array.isArray((body as { results?: unknown })?.results) ? ((body as { results: unknown[] }).results) : [];
  const out: Place[] = [];
  for (const r of results) {
    const p = placeFromGoogle(r);
    if (p) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/** A name a person could really have: at least two letters, not just digits or symbols. */
export function plausibleName(v: string): boolean {
  return /\p{L}[\p{L}\p{M}'.\- ]*\p{L}/u.test(v.trim()) && v.trim().length >= 2;
}

/** A phone number that is not an obvious fake: 10 digits starting 6 to 9, and not one digit repeated eight or more times. */
export function plausiblePhone(tenDigits: string): boolean {
  if (!/^[6-9]\d{9}$/.test(tenDigits)) return false;
  const counts = new Map<string, number>();
  for (const d of tenDigits) counts.set(d, (counts.get(d) ?? 0) + 1);
  return Math.max(...counts.values()) < 8;
}

export type PinCheck = { ok: true; checked: boolean } | { ok: false; error: string };

/** Does the map pin sit in the pincode the customer typed? When the lookup could not run, the address is accepted unchecked. */
export function pinMatchesPincode(pinPincode: string | null, typed: string): PinCheck {
  if (!pinPincode) return { ok: true, checked: false };
  if (pinPincode === typed) return { ok: true, checked: true };
  return { ok: false, error: `The map pin is in ${pinPincode}, but you entered ${typed}. Move the pin or fix the pincode.` };
}

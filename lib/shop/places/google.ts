import "server-only";
import { createBreaker } from "../breaker";
import { placesFromGoogle, type Place } from "./rules";

// The only place that talks to Google. GOOGLE_MAPS_SERVER_KEY is restricted to the Geocoding API and never leaves the server.
const BASE = "https://maps.googleapis.com/maps/api/geocode/json";
const breaker = createBreaker({ failures: 5, restMs: 30_000 });

async function geocode(params: Record<string, string>): Promise<Place[] | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY?.trim();
  if (!key || !breaker.allows()) return null;
  const url = `${BASE}?${new URLSearchParams({ ...params, region: "in", language: "en", key }).toString()}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    if (!res.ok) {
      breaker.fail();
      return null;
    }
    breaker.ok();
    const body = (await res.json()) as { status?: string };
    if (body.status === "ZERO_RESULTS") return [];
    if (body.status !== "OK") return null;
    return placesFromGoogle(body);
  } catch {
    breaker.fail();
    return null;
  }
}

/** The address at a point. null when the lookup could not run, [] shaped as null place when nothing is there. */
export async function reverseGeocode(lat: number, lng: number): Promise<Place | null | undefined> {
  const found = await geocode({ latlng: `${lat},${lng}` });
  if (found === null) return undefined; // lookup unavailable
  return found[0] ?? null; // null: no address at this point
}

export async function searchPlaces(q: string): Promise<Place[] | null> {
  return geocode({ address: q, components: "country:IN" });
}

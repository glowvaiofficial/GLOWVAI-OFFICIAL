import { INDIA_BOUNDS } from "@/lib/vendor/validation";
import { isOwnImageUrl } from "@/lib/catalog/imageUpload";
import { checkHours, checkServicePincodes, type Checked } from "@/lib/vendor-web/validation";

export interface ProfilePatch {
  servicePincodes?: string[];
  operatingHours?: { openTime: string; closeTime: string; isOpenToday: boolean };
  coordinates?: { latitude: number; longitude: number };
  /** null clears it. */
  displayName?: string | null;
  photoUrl?: string | null;
}

const ALLOWED = ["servicePincodes", "operatingHours", "coordinates", "displayName", "photoUrl"];

/**
 * Validates the body of PATCH /api/vendor/profile. Unknown fields, non-arrays, duplicates and bad values are refused
 * (never silently dropped). The store pincode is always first in the result. Pure: no I/O.
 */
export function parseProfilePatch(body: unknown, storePincode: string): Checked<ProfilePatch> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body", error: "Send the details as a JSON object." };
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).find((k) => !ALLOWED.includes(k));
  if (unknown) return { ok: false, field: unknown, error: "That detail cannot be changed here." };
  if (ALLOWED.every((k) => b[k] === undefined)) return { ok: false, field: "body", error: "Send the pincodes, the opening hours or the store location to change." };
  const out: ProfilePatch = {};
  if (b.servicePincodes !== undefined) {
    if (!Array.isArray(b.servicePincodes)) return { ok: false, field: "servicePincodes", error: "Send the pincodes as a list." };
    if (b.servicePincodes.length > 40 || b.servicePincodes.some((p) => typeof p !== "string")) return { ok: false, field: "servicePincodes", error: "Every service pincode must be a valid 6-digit pincode." };
    const seen = new Set<string>();
    for (const raw of b.servicePincodes as string[]) {
      const p = raw.trim();
      if (seen.has(p)) return { ok: false, field: "servicePincodes", error: `Pincode ${p} is listed twice.` };
      seen.add(p);
    }
    const r = checkServicePincodes(b.servicePincodes as string[], storePincode);
    if (!r.ok) return r;
    out.servicePincodes = r.value;
  }
  if (b.operatingHours !== undefined) {
    const h = b.operatingHours as Record<string, unknown> | null;
    if (!h || typeof h !== "object" || Array.isArray(h)) return { ok: false, field: "operatingHours", error: "Send the opening hours as an object." };
    if (Object.keys(h).some((k) => !["openTime", "closeTime", "isOpenToday"].includes(k))) return { ok: false, field: "operatingHours", error: "Send only the opening time, closing time and open today." };
    if (typeof h.isOpenToday !== "boolean") return { ok: false, field: "operatingHours", error: "Say whether the store is open today." };
    const r = checkHours(h.openTime, h.closeTime, h.isOpenToday);
    if (!r.ok) return r;
    out.operatingHours = r.value;
  }
  if (b.coordinates !== undefined) {
    const c = b.coordinates as Record<string, unknown> | null;
    if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).some((k) => k !== "latitude" && k !== "longitude")) return { ok: false, field: "coordinates", error: "Send the store location as latitude and longitude." };
    const { latitude, longitude } = c;
    if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return { ok: false, field: "coordinates", error: "The store location must be numbers." };
    if (latitude < INDIA_BOUNDS.minLat || latitude > INDIA_BOUNDS.maxLat || longitude < INDIA_BOUNDS.minLng || longitude > INDIA_BOUNDS.maxLng) return { ok: false, field: "coordinates", error: "The store location must be in India." };
    out.coordinates = { latitude: Math.round(latitude * 1e6) / 1e6, longitude: Math.round(longitude * 1e6) / 1e6 };
  }
  if (b.displayName !== undefined) {
    const name = typeof b.displayName === "string" ? b.displayName.normalize("NFC").replace(/\s+/g, " ").trim() : b.displayName === null ? null : undefined;
    if (name === undefined || (name !== null && (name.length < 2 || name.length > 60))) return { ok: false, field: "displayName", error: "The store name must be 2 to 60 characters." };
    if (name !== null && /[<>\p{Cc}]/u.test(name)) return { ok: false, field: "displayName", error: "The store name has a character that is not allowed." };
    out.displayName = name;
  }
  if (b.photoUrl !== undefined) {
    if (b.photoUrl !== null && !(typeof b.photoUrl === "string" && isOwnImageUrl(b.photoUrl))) return { ok: false, field: "photoUrl", error: "Add the photo from the app." };
    out.photoUrl = b.photoUrl as string | null;
  }
  return { ok: true, value: out };
}

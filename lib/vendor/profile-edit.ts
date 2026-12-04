import { checkHours, checkServicePincodes, type Checked } from "@/lib/vendor-web/validation";

export interface ProfilePatch {
  servicePincodes?: string[];
  operatingHours?: { openTime: string; closeTime: string; isOpenToday: boolean };
}

const ALLOWED = ["servicePincodes", "operatingHours"];

/**
 * Validates the body of PATCH /api/vendor/profile. Unknown fields, non-arrays, duplicates and bad values are refused
 * (never silently dropped). The store pincode is always first in the result. Pure: no I/O.
 */
export function parseProfilePatch(body: unknown, storePincode: string): Checked<ProfilePatch> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body", error: "Send the details as a JSON object." };
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).find((k) => !ALLOWED.includes(k));
  if (unknown) return { ok: false, field: unknown, error: "That detail cannot be changed here." };
  if (b.servicePincodes === undefined && b.operatingHours === undefined) return { ok: false, field: "body", error: "Send the pincodes or the opening hours to change." };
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
  return { ok: true, value: out };
}

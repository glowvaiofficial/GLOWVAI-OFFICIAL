// What a store changed about itself, in plain words for the admin's timeline (vendorActivity). Pure: no reads or writes.
type Doc = Record<string, unknown>;
export interface ActivityEntry { kind: "LOCATION" | "PINCODES" | "HOURS" | "ONLINE" | "OFFLINE" | "NAME" | "PHOTO"; from: string; to: string }

/** Newest first when read in id order, so the admin reads the latest entries of one store without a database index. */
export const activityId = (vendorId: string, at: number, kind: string): string => `${vendorId}_${String(9_999_999_999_999 - at).padStart(13, "0")}_${kind}`;

const pin = (v: unknown): string => {
  const c = (v ?? {}) as Doc;
  return typeof c.latitude === "number" && typeof c.longitude === "number" ? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` : "";
};
const pins = (v: unknown): string => (Array.isArray(v) ? v.map(String).join(", ") : "");
const hours = (v: unknown): string => {
  const h = (v ?? {}) as Doc;
  return typeof h.openTime === "string" && typeof h.closeTime === "string" ? `${h.openTime} to ${h.closeTime}` : "";
};

/** One entry per thing that really changed. Saving the same value again records nothing. */
export function profileActivity(before: Doc, patch: Doc): ActivityEntry[] {
  const out: ActivityEntry[] = [];
  const add = (kind: ActivityEntry["kind"], key: string, show: (v: unknown) => string) => {
    if (patch[key] === undefined) return;
    const from = show(before[key]);
    const to = show(patch[key]);
    if (from !== to) out.push({ kind, from, to });
  };
  add("LOCATION", "coordinates", pin);
  add("PINCODES", "servicePincodes", pins);
  add("HOURS", "operatingHours", hours);
  add("NAME", "displayName", (v) => (typeof v === "string" ? v : ""));
  add("PHOTO", "photoUrl", (v) => (typeof v === "string" ? v : ""));
  return out;
}

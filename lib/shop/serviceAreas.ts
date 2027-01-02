// Service areas set by staff in the Super Admin console (collection admin_serviceAreas, one document per area).
// The shop reads them to decide whether a pincode can be served. Pure rules first, then a small cached reader.
//
// Safe default: when NO area is configured at all, every pincode is serviceable (the shop behaves as it did before the
// admin Service Areas module existed). As soon as one area is configured, a pincode that no area covers is refused, and
// a covered pincode is served only while one of the areas covering it is open.
import type { Firestore } from "firebase-admin/firestore";
import { OUTSIDE_AREA_MESSAGE } from "../delivery/rules";
import { readDeliveryRules } from "../delivery/rulesStore";

export const SERVICE_AREAS_COLLECTION = "admin_serviceAreas";

export interface AreaRow {
  area: string;
  pincodes: string[];
  acceptingOrders: boolean;
  suspendedUntil: number | null;
  holidays: string[];
  hours: string;
}

export type ServiceVerdict =
  | { serviceable: true; area: string | null }
  | { serviceable: false; reason: "NOT_COVERED" | "AREA_PAUSED"; area: string | null; message: string };

const HOURS_PATTERN = /^(\d{2}):(\d{2}) to (\d{2}):(\d{2})$/;
const IST_OFFSET_MS = 330 * 60_000;

export const NOT_COVERED_MESSAGE = "We do not deliver to this pincode yet. Try another address.";
export const AREA_PAUSED_MESSAGE = "We are not taking orders for this area right now. Please try again later.";

/** Reads one stored area document into a row, or null for a document that is not a configured area. Never throws. */
export function readAreaRow(id: string, data: unknown): AreaRow | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.configured === false) return null;
  const pincodes = Array.isArray(d.pincodes) ? d.pincodes.filter((p): p is string => typeof p === "string" && /^\d{6}$/.test(p)) : [];
  const until = typeof d.suspendedUntil === "string" ? new Date(d.suspendedUntil).getTime() : NaN;
  return {
    area: typeof d.area === "string" && d.area ? d.area : id,
    pincodes,
    acceptingOrders: d.acceptingOrders === true,
    suspendedUntil: Number.isFinite(until) ? until : null,
    holidays: Array.isArray(d.holidays) ? d.holidays.filter((h): h is string => typeof h === "string") : [],
    hours: typeof d.hours === "string" ? d.hours.trim() : "",
  };
}

// Same reading as the admin console (IST window). Blank or unreadable hours mean no time limit here.
function insideHours(hours: string, now: number): boolean {
  const m = HOURS_PATTERN.exec(hours);
  if (!m) return true;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  const ist = new Date(now + IST_OFFSET_MS);
  const minutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return minutes >= start && minutes < end;
}

/** An area takes orders only when it is accepting, not suspended, not on a holiday today (IST) and inside its hours. */
export function isAreaOpen(a: AreaRow, now: number): boolean {
  if (!a.acceptingOrders) return false;
  if (a.suspendedUntil !== null && now < a.suspendedUntil) return false;
  if (a.holidays.includes(new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10))) return false;
  return insideHours(a.hours, now);
}

export function checkServiceable(areas: AreaRow[], pincode: string, now: number): ServiceVerdict {
  if (areas.length === 0) return { serviceable: true, area: null };
  const covering = areas.filter((a) => a.pincodes.includes(pincode));
  if (covering.length === 0) return { serviceable: false, reason: "NOT_COVERED", area: null, message: NOT_COVERED_MESSAGE };
  const open = covering.find((a) => isAreaOpen(a, now));
  if (open) return { serviceable: true, area: open.area };
  return { serviceable: false, reason: "AREA_PAUSED", area: covering[0].area, message: AREA_PAUSED_MESSAGE };
}

/** The names of the open areas that cover a pincode. Empty when none is configured (the caller treats that as "no restriction"). */
export function openAreaNamesFor(areas: AreaRow[], pincode: string, now: number): string[] {
  return areas.filter((a) => a.pincodes.includes(pincode) && isAreaOpen(a, now)).map((a) => a.area);
}

// Per-instance cache (30 seconds), so a busy checkout does not read the collection on every request.
const TTL_MS = Number(process.env.SERVICE_AREA_CACHE_MS) >= 0 && process.env.SERVICE_AREA_CACHE_MS ? Number(process.env.SERVICE_AREA_CACHE_MS) : 30_000;
let cache: { at: number; rows: AreaRow[] } | null = null;

/** The cached rows without a read (empty when never loaded). */
export function peekServiceAreas(): AreaRow[] {
  return cache?.rows ?? [];
}

export function clearServiceAreaCache(): void {
  cache = null;
}

export async function loadServiceAreas(store: Firestore, now = Date.now()): Promise<AreaRow[]> {
  if (cache && now - cache.at < TTL_MS) return cache.rows;
  const snap = await store.collection(SERVICE_AREAS_COLLECTION).limit(500).get();
  const rows = snap.docs.map((d) => readAreaRow(d.id, d.data())).filter((r): r is AreaRow => r !== null);
  cache = { at: now, rows };
  return rows;
}

/** The verdict for a pincode from the stored areas. Never throws: when the areas cannot be read the order is allowed (fail open, logged). */
export async function serviceVerdict(store: Firestore, pincode: string, now = Date.now()): Promise<ServiceVerdict> {
  // The owner's delivery area (an empty list refuses nothing; an unreadable one reads as empty).
  const { pincodes } = await readDeliveryRules(store, now);
  if (pincodes.length && !pincodes.includes(pincode)) return { serviceable: false, reason: "NOT_COVERED", area: null, message: OUTSIDE_AREA_MESSAGE };
  try {
    return checkServiceable(await loadServiceAreas(store, now), pincode, now);
  } catch {
    console.error("service areas could not be read; allowing the order");
    return { serviceable: true, area: null };
  }
}

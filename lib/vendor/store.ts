// Reads the vendor's application and the admin overlay (2 document reads), with a 30-second per-instance cache so
// polling screens do not spend the shared free Firestore quota. Writes made by this server update the cache directly.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { loadServiceAreas, peekServiceAreas } from "@/lib/shop/serviceAreas";
import { applicationIdFor, operatingVendor, overlayPincodes, toVendorMe, type OperatingVendor, type VendorMe } from "./state";

type Doc = Record<string, unknown>;

export interface VendorRecord {
  uid: string;
  app: Doc | null;
  overlay: Doc | null;
  at: number;
}

const CACHE_MS = 30_000;
const MAX_ENTRIES = 1000;
const cache = new Map<string, VendorRecord>();

export const applicationRef = (uid: string) => db().collection("vendorApplications").doc(applicationIdFor(uid));
export const overlayRef = (uid: string) => db().collection("admin_vendors").doc(applicationIdFor(uid));
export const inventoryCol = (uid: string) => db().collection("vendors").doc(uid).collection("vendorInventory");

export function remember(uid: string, app: Doc | null, overlay: Doc | null): VendorRecord {
  const record = { uid, app, overlay, at: Date.now() };
  cache.delete(uid);
  cache.set(uid, record);
  // Map keeps insertion order: drop the oldest entries.
  while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  return record;
}

export function forget(uid: string) {
  cache.delete(uid);
}

export async function loadVendor(uid: string, opts: { fresh?: boolean } = {}): Promise<VendorRecord> {
  const hit = cache.get(uid);
  if (!opts.fresh && hit && Date.now() - hit.at < CACHE_MS) return hit;
  // The admin service areas (cached 30 s) are read first so operatorOf can apply the vendor's assigned areas.
  await loadServiceAreas(db()).catch(() => undefined);
  const [app, overlay] = await db().getAll(applicationRef(uid), overlayRef(uid));
  return remember(uid, app.exists ? (app.data() as Doc) : null, overlay.exists ? (overlay.data() as Doc) : null);
}

/** Applies fields this server just wrote to the application doc to the cached copy. */
export function patchCachedApplication(uid: string, patch: Doc) {
  const hit = cache.get(uid);
  if (hit?.app) remember(uid, { ...hit.app, ...patch }, hit.overlay);
  else forget(uid);
}

// Stores whose pincodes staff wrote in the admin panel (admin_vendors.serviceArea, free text): a query on the store's own
// list cannot find them. Kept for a minute; only stores with that field are read.
let staffPins: { at: number; rows: { uid: string; pins: string[] }[] } | null = null;
const STAFF_PINS_MS = 60_000;

async function staffPincodeStores(store: Firestore): Promise<{ uid: string; pins: string[] }[]> {
  if (staffPins && Date.now() - staffPins.at < STAFF_PINS_MS) return staffPins.rows;
  const snap = await store.collection("admin_vendors").where("serviceArea", ">", "").limit(500).get();
  const rows = snap.docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => ({ uid: d.id.slice(5), pins: overlayPincodes(d.data() as Doc) ?? [] })).filter((r) => r.pins.length > 0);
  staffPins = { at: Date.now(), rows };
  return rows;
}

/** The stores to ask for a pincode: those that list it, and those staff gave it to. The caller still checks each one. */
export async function storeUidsFor(store: Firestore, pincode: string, limit: number): Promise<string[]> {
  const [own, staff] = await Promise.all([
    store.collection("vendorApplications").where("servicePincodes", "array-contains", pincode).limit(limit).get(),
    staffPincodeStores(store).catch(() => []),
  ]);
  const uids = own.docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => d.id.slice(5));
  return [...new Set([...uids, ...staff.filter((s) => s.pins.includes(pincode)).map((s) => s.uid)])].slice(0, limit);
}

export const meOf = (r: VendorRecord): VendorMe => toVendorMe(r.uid, r.app, r.overlay);
export const operatorOf = (r: VendorRecord): OperatingVendor => operatingVendor(r.uid, r.app, r.overlay, peekServiceAreas());

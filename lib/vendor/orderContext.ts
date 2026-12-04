import "server-only";
import { db } from "@/lib/shop/server";
import { commissionRate } from "./ledger";
import { storePointOf, type FlowContext } from "./orderFlow";
import type { VendorRecord } from "./store";

type Doc = Record<string, unknown>;

const COMMISSION_TTL_MS = 2 * 60_000;
const VEHICLE_TTL_MS = 5 * 60_000;
const VEHICLE_CACHE_MAX = 500;
let commissionCache: { at: number; pct: number | null } | null = null;
const vehicleCache = new Map<string, { at: number; vehicle: string | null }>();

async function commissionPct(): Promise<number | null> {
  if (commissionCache && Date.now() - commissionCache.at < COMMISSION_TTL_MS) return commissionCache.pct;
  try {
    const snap = await db().collection("admin_config").doc("financeSettings").get();
    commissionCache = { at: Date.now(), pct: commissionRate(snap.exists ? (snap.data() as Doc) : null) };
  } catch {
    return commissionCache?.pct ?? null;
  }
  return commissionCache.pct;
}

/** Vehicle labels of the riders on these orders (one batched read for the ones not cached). Only the vehicle field is read. */
async function vehicles(partnerIds: string[]): Promise<Map<string, string | null>> {
  const now = Date.now();
  const out = new Map<string, string | null>();
  const missing: string[] = [];
  for (const id of new Set(partnerIds)) {
    const hit = vehicleCache.get(id);
    if (hit && now - hit.at < VEHICLE_TTL_MS) out.set(id, hit.vehicle);
    else missing.push(id);
  }
  if (missing.length) {
    try {
      const store = db();
      const snaps = await store.getAll(...missing.slice(0, 30).map((id) => store.collection("deliveryPartners").doc(id)));
      for (const s of snaps) {
        const v = typeof s.get("vehicle") === "string" ? String(s.get("vehicle")).trim() : "";
        const vehicle = v || null;
        out.set(s.id, vehicle);
        vehicleCache.set(s.id, { at: now, vehicle });
        while (vehicleCache.size > VEHICLE_CACHE_MAX) vehicleCache.delete(vehicleCache.keys().next().value as string);
      }
    } catch {
      /* the vehicle is a nicety: the order still shows the rider's first name */
    }
  }
  return out;
}

/** Builds the per-order context for toVendorOrder: the store's pin, the admin's commission, and each rider's vehicle. */
export async function flowContextFor(record: VendorRecord, orders: Doc[]): Promise<(order: Doc) => FlowContext> {
  const store = storePointOf(record.app, record.overlay);
  const riderIds = orders.map((o) => (typeof o.deliveryPartnerId === "string" ? o.deliveryPartnerId : "")).filter(Boolean);
  const [pct, byRider] = await Promise.all([commissionPct(), riderIds.length ? vehicles(riderIds) : Promise.resolve(new Map<string, string | null>())]);
  return (order) => ({ store, commissionPct: pct, riderVehicle: byRider.get(typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : "") ?? null });
}

// Maintenance mode, saved by the Super Admin console on siteContent/homeLayout (field "maintenance"), read the same way
// the layout API reads it. While it is on, new orders and new payments are refused with a 503 and the saved message.
// Orders already placed keep working: the Razorpay verify and webhook routes, vendor accept and the rider routes are not
// blocked (money may already have been taken). Never throws: an unreadable flag means "not in maintenance".
import type { Firestore } from "firebase-admin/firestore";
import { readMaintenance, type Maintenance } from "./homeLayout";

const TTL_MS = Number(process.env.MAINTENANCE_CACHE_MS) >= 0 && process.env.MAINTENANCE_CACHE_MS ? Number(process.env.MAINTENANCE_CACHE_MS) : 10_000;
let cache: { at: number; value: Maintenance } | null = null;

export function clearMaintenanceCache(): void {
  cache = null;
}

/** The saved flag, as the layout API shows it. `until` is only shown to customers; staff switch maintenance off. */
export function maintenanceActive(m: Maintenance): boolean {
  return m.enabled;
}

export async function loadMaintenance(store: Firestore, now = Date.now()): Promise<Maintenance> {
  if (cache && now - cache.at < TTL_MS) return cache.value;
  const snap = await store.collection("siteContent").doc("homeLayout").get();
  const value = readMaintenance(snap.exists ? snap.data() : undefined);
  cache = { at: now, value };
  return value;
}

/** A refusal for the caller to return, or null when ordering is open. */
export async function maintenanceRefusal(store: Firestore, now = Date.now()): Promise<{ status: 503; body: { ok: false; code: "MAINTENANCE"; error: string } } | null> {
  try {
    const m = await loadMaintenance(store, now);
    if (!maintenanceActive(m)) return null;
    return { status: 503, body: { ok: false, code: "MAINTENANCE", error: m.message } };
  } catch {
    return null;
  }
}

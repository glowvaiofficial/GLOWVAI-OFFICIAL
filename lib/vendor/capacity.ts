// Vendor order capacity (pure). OFF by default: admin_config/vendorRouting.maxActiveOrders = 0 means no limit.
// When it is above 0, a store that already holds that many active orders is skipped when a new order is pushed.
// If EVERY candidate store is full, nobody is skipped (the current behaviour), so an order is never stranded.
export const ACTIVE_ORDER_STATUSES = ["PLACED", "ACCEPTED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"] as const;

export interface CapacitySplit {
  /** Stores that stay in the candidate list. */
  eligible: string[];
  /** Stores skipped because they are at or over the limit, with the reason recorded in routingShadow. */
  skipped: { uid: string; reason: "AT_CAPACITY"; active: number }[];
  /** True when every store was full and the full list was kept. */
  allFull: boolean;
}

export function splitByCapacity(uids: readonly string[], activeCounts: Readonly<Record<string, number>>, maxActiveOrders: number): CapacitySplit {
  const limit = Math.floor(Number(maxActiveOrders));
  if (!Number.isFinite(limit) || limit <= 0) return { eligible: [...uids], skipped: [], allFull: false };
  const eligible: string[] = [];
  const full: CapacitySplit["skipped"] = [];
  for (const uid of uids) {
    const active = Math.max(0, Math.floor(Number(activeCounts[uid]) || 0));
    if (active >= limit) full.push({ uid, reason: "AT_CAPACITY", active });
    else eligible.push(uid);
  }
  if (uids.length > 0 && eligible.length === 0) return { eligible: [...uids], skipped: [], allFull: true };
  return { eligible, skipped: full, allFull: false };
}

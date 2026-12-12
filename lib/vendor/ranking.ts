// Vendor ranking (Phase 3). Pure. Given the stores that could take an order, orders them best first. It is OFF by default
// (admin_config/vendorRouting.rankingEnabled): while off it is only computed and written to routingShadow/{orderId} so the
// owner can compare what it would have chosen with what happened. Nothing here changes who can accept an order.
export interface RankCandidate {
  uid: string;
  /** Straight-line km from the store to the customer's drop, or null when a location is missing. */
  distanceKm: number | null;
  /** Share of the order's lines this store has in stock, 0 to 1. */
  stockCoverage: number;
  /** Seconds since the store app was last seen (smaller is better). */
  seenAgoSec: number;
  /** Share of recent offers this store accepted, 0 to 1, or null when unknown (a new store is not punished). */
  acceptRate: number | null;
}

export interface Ranked {
  uid: string;
  score: number;
}

/** Higher is better. Weights: stock 45, nearness 30, being present 15, past accepting 10. All inputs are clamped. */
export function scoreOf(c: RankCandidate): number {
  const stock = Math.min(1, Math.max(0, c.stockCoverage)) * 45;
  const near = c.distanceKm === null ? 0.4 : Math.max(0, 1 - Math.min(Math.max(0, c.distanceKm), 10) / 10);
  const present = Math.max(0, 1 - Math.min(Math.max(0, c.seenAgoSec), 1800) / 1800);
  const accept = c.acceptRate === null ? 0.7 : Math.min(1, Math.max(0, c.acceptRate));
  return Math.round((stock + near * 30 + present * 15 + accept * 10) * 100) / 100;
}

/** Best first; equal scores keep a stable order by uid so the result never flips between runs. */
export function rankStores(candidates: readonly RankCandidate[]): Ranked[] {
  return candidates.map((c) => ({ uid: c.uid, score: scoreOf(c) })).sort((a, b) => b.score - a.score || a.uid.localeCompare(b.uid));
}

/** How many of the best stores a push goes to when ranking is on. The others still see the order in their offer list. */
export const RANKED_PUSH_COUNT = 3;

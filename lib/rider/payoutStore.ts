// Reads the rider payout rule from the dispatch settings document (deliverySettings/dispatch, field `payout`), cached for 30 s per
// server instance. Shared by the dispatch service (offers, accept) and the portal (jobs, earnings, history).
import "server-only";
import { db } from "@/lib/shop/server";
import { cleanPayout, NO_PAYOUT, type PayoutRule } from "./payout";
import type { Doc } from "./rules";

let cache: { at: number; value: PayoutRule } | null = null;

export async function readPayoutRule(now = Date.now()): Promise<PayoutRule> {
  if (cache && now - cache.at < 30_000) return cache.value;
  let value: PayoutRule = NO_PAYOUT;
  try {
    const s = await db().collection("deliverySettings").doc("dispatch").get();
    value = cleanPayout(s.exists ? (s.data() as Doc) : null);
  } catch {
    // Unreadable settings: no payout rule (earnings show 0, not configured).
  }
  cache = { at: now, value };
  return value;
}

/** Test hook: forget the cached rule. */
export function resetPayoutCache(): void {
  cache = null;
}

// Server reads of the admin's product discounts and cost settings.
import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { readDiscountRules, type DiscountRule } from "@/lib/pricing/productDiscounts";
import { readProfitSettings, type ProfitSettings } from "@/lib/pricing/profit";

const CONFIG = "admin_config";
const DISCOUNTS = "productDiscounts";
const PROFIT = "profitSettings";
const CACHE_MS = 10_000;

let discounts: { at: number; value: DiscountRule[] } | null = null;
let profit: { at: number; value: ProfitSettings } | null = null;

/** The discount rules for lists and the bag, at most 10 seconds old (`fresh`: read now, for an order). When they cannot be read, the last known ones are used. */
export async function discountRules(store: Firestore, now = Date.now(), fresh = false): Promise<DiscountRule[]> {
  if (!fresh && discounts && now - discounts.at < CACHE_MS && now >= discounts.at) return discounts.value;
  try {
    const snap = await store.collection(CONFIG).doc(DISCOUNTS).get();
    discounts = { at: now, value: readDiscountRules(snap.exists ? snap.data() : null) };
  } catch {
    console.error("[discounts] rules not read");
    return discounts?.value ?? [];
  }
  return discounts.value;
}

/** The rules as they are at this instant, read inside the order's transaction, so a saved change always counts. */
export async function discountRulesTx(tx: Transaction, store: Firestore): Promise<DiscountRule[]> {
  const snap = await tx.get(store.collection(CONFIG).doc(DISCOUNTS));
  return readDiscountRules(snap.exists ? snap.data() : null);
}

/** The cost settings, at most 30 seconds old. Defaults when never saved or unreadable: a cost setting never stops an order. */
export async function profitSettings(store: Firestore, now = Date.now()): Promise<ProfitSettings> {
  if (profit && now - profit.at < 30_000 && now >= profit.at) return profit.value;
  try {
    const snap = await store.collection(CONFIG).doc(PROFIT).get();
    profit = { at: now, value: readProfitSettings(snap.exists ? snap.data() : null) };
    return profit.value;
  } catch {
    console.error("[profit] settings not read");
    return profit?.value ?? readProfitSettings(null);
  }
}

export function resetPricingCacheForTests(): void {
  discounts = null;
  profit = null;
}

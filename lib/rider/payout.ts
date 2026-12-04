// Rider payout rule (December 2026): what one delivery pays the rider. Pure functions, no Firestore, so the rule can be tested.
// The rule lives inside the dispatch settings document (`deliverySettings/dispatch`, field `payout`), edited only through the admin.
// Nothing here invents a default money value: with no rule the amount is 0 and `configured` is false.
import { earningFor, type Doc, type Rates } from "./rules";

export interface PayoutRule {
  enabled: boolean;
  /** Rupees per delivery. */
  base: number;
  /** Rupees per kilometre of the store-to-customer distance. */
  perKm: number;
  /** Optional floor and ceiling per delivery, rupees. null = none. */
  min: number | null;
  max: number | null;
}

export const NO_PAYOUT: PayoutRule = { enabled: false, base: 0, perKm: 0, min: null, max: null };
/** Caps that keep a typo or a hostile value from becoming a real payout. */
export const PAYOUT_CAPS = { base: 2000, perKm: 200, bound: 5000, kmCap: 100 } as const;

const money = (v: unknown, max: number): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, max) : null;
};

/** The saved rule, cleaned. Anything missing, negative or not a number counts as not set. */
export function cleanPayout(doc: Doc | null | undefined): PayoutRule {
  const p = doc && typeof doc === "object" && doc.payout && typeof doc.payout === "object" ? (doc.payout as Doc) : null;
  if (!p) return NO_PAYOUT;
  const min = money(p.min, PAYOUT_CAPS.bound);
  let max = money(p.max, PAYOUT_CAPS.bound);
  if (min !== null && max !== null && max < min) max = min;
  return { enabled: p.enabled === true, base: money(p.base, PAYOUT_CAPS.base) ?? 0, perKm: money(p.perKm, PAYOUT_CAPS.perKm) ?? 0, min, max };
}

/** A rule counts as configured only when it is switched on and pays something. */
export const payoutConfigured = (r: PayoutRule): boolean => r.enabled && (r.base > 0 || r.perKm > 0);

export interface Earning {
  /** Whole rupees. 0 when nothing is configured. */
  amount: number;
  configured: boolean;
}

/** base + per-km x distance, then the minimum and maximum, rounded to whole rupees. Unknown distance pays the base only. */
export function payoutFor(rule: PayoutRule, km: number | null): Earning {
  if (!payoutConfigured(rule)) return { amount: 0, configured: false };
  const dist = km !== null && Number.isFinite(km) && km > 0 ? Math.min(km, PAYOUT_CAPS.kmCap) : 0;
  let v = rule.base + rule.perKm * dist;
  if (rule.min !== null && v < rule.min) v = rule.min;
  if (rule.max !== null && v > rule.max) v = rule.max;
  return { amount: Math.max(0, Math.round(v)), configured: true };
}

/**
 * The earning for a trip. The new rule wins when it is configured; otherwise the older "Per-delivery rate" (deliverySettings/rates)
 * still applies so a rate the owner already set keeps working. Both unset: 0 and not configured.
 */
export function resolveEarning(rule: PayoutRule, legacy: Rates, km: number | null): Earning {
  if (payoutConfigured(rule)) return payoutFor(rule, km);
  const old = earningFor(legacy, km).amount;
  const set = legacy.base > 0 || legacy.perKm > 0 || legacy.incentive > 0;
  return { amount: set ? Math.round(old) : 0, configured: set };
}

/** The earning stored on an accepted order (`dispatch.rider.riderEarning`), or null when the order has none yet. */
export function storedEarning(order: Doc): number | null {
  const r = ((order.dispatch ?? {}) as Doc).rider as Doc | undefined;
  const v = r?.riderEarning;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}
export function storedConfigured(order: Doc): boolean {
  const r = ((order.dispatch ?? {}) as Doc).rider as Doc | undefined;
  return r?.earningConfigured === true;
}

/** Earning of an order for display: the stored value when accepted, else computed from the current rule. */
export function earningOfOrder(order: Doc, rule: PayoutRule, legacy: Rates, km: number | null): Earning {
  const s = storedEarning(order);
  if (s !== null) return { amount: s, configured: storedConfigured(order) || s > 0 };
  return resolveEarning(rule, legacy, km);
}

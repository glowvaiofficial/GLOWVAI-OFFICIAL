// Product discounts set by the admin (Firestore admin_config/productDiscounts). Pure, no Firebase: the shop server, the
// admin console and the customer app each keep this same file, and a test in each repo pins the same prices.
//
//  - A rule covers one product, one category or all products, takes 2% to 30% off the MRP and has a start, an optional
//    end and a switch. The times are looked at when a price is read, so a discount starts and ends by itself.
//  - Product beats category, category beats all products. Rules never add up.
//  - Price = MRP minus the discount, to the nearest rupee. When the product already sells for less than that, it keeps its
//    lower price: a discount never raises a price and never adds to an existing one.
export const DISCOUNT_MIN = 2;
export const DISCOUNT_MAX = 30;
export const MAX_DISCOUNT_RULES = 500;

export type DiscountScope = "product" | "category" | "all";

export interface DiscountRule {
  id: string;
  scope: DiscountScope;
  /** The product id or the category; null for all products. */
  target: string | null;
  percent: number;
  startsAt: number;
  endsAt: number | null;
  enabled: boolean;
}

const time = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);

/** A stored rule, or null when anything is missing or out of range (such a rule never changes a price). */
export function readDiscountRule(raw: unknown): DiscountRule | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const id = typeof d.id === "string" && /^[A-Za-z0-9-]{4,40}$/.test(d.id) ? d.id : null;
  const scope = d.scope === "product" || d.scope === "category" || d.scope === "all" ? d.scope : null;
  const target = typeof d.target === "string" && d.target.trim() !== "" && d.target.length <= 140 ? d.target.trim() : null;
  const percent = typeof d.percent === "number" && Number.isInteger(d.percent) && d.percent >= DISCOUNT_MIN && d.percent <= DISCOUNT_MAX ? d.percent : null;
  const startsAt = time(d.startsAt);
  const hasEnd = d.endsAt !== null && d.endsAt !== undefined;
  const endsAt = hasEnd ? time(d.endsAt) : null;
  if (!id || !scope || percent === null || startsAt === null || (hasEnd && endsAt === null)) return null;
  if (scope !== "all" && !target) return null;
  if (endsAt !== null && endsAt <= startsAt) return null;
  return { id, scope, target: scope === "all" ? null : target, percent, startsAt, endsAt, enabled: d.enabled === true };
}

export function readDiscountRules(raw: unknown): DiscountRule[] {
  const list = raw && typeof raw === "object" ? (raw as { rules?: unknown }).rules : null;
  if (!Array.isArray(list)) return [];
  return list.slice(0, MAX_DISCOUNT_RULES).map(readDiscountRule).filter((r): r is DiscountRule => r !== null);
}

export const isDiscountLive = (r: DiscountRule, now: number): boolean => r.enabled && now >= r.startsAt && (r.endsAt === null || now < r.endsAt);

const sameText = (a: string | null, b: string): boolean => a !== null && a.toLowerCase() === b.trim().toLowerCase();
const RANK: Record<DiscountScope, number> = { product: 3, category: 2, all: 1 };

/** The one rule for a product right now, or null. Two live rules of the same kind: the larger percentage, then the lower id. */
export function discountRuleFor(rules: readonly DiscountRule[], product: { id: string; category: string }, now: number): DiscountRule | null {
  let best: DiscountRule | null = null;
  for (const r of rules) {
    if (!isDiscountLive(r, now)) continue;
    if (r.scope === "product" && r.target !== product.id) continue;
    if (r.scope === "category" && !sameText(r.target, product.category)) continue;
    if (!best || RANK[r.scope] > RANK[best.scope] || (r.scope === best.scope && (r.percent > best.percent || (r.percent === best.percent && r.id < best.id)))) best = r;
  }
  return best;
}

/** MRP minus the percentage, to the nearest whole rupee, never under 1. */
export const discountedPrice = (mrp: number, percent: number): number => Math.max(1, Math.round((mrp * (100 - percent)) / 100));

export interface DiscountedPrice {
  price: number;
  /** The rule that set the price, or null when the product sells at its own price. */
  rule: DiscountRule | null;
}

export function priceWithDiscount(rules: readonly DiscountRule[], product: { id: string; category: string; price: number; mrp: number }, now: number): DiscountedPrice {
  const own = { price: product.price, rule: null };
  if (!(product.price > 0)) return own;
  const rule = discountRuleFor(rules, product, now);
  if (!rule) return own;
  const price = discountedPrice(Math.max(product.mrp, product.price), rule.percent);
  return price < product.price ? { price, rule } : own;
}

/** The next moment a price can change by itself (a rule starts or ends), or null. */
export function nextDiscountChange(rules: readonly DiscountRule[], now: number): number | null {
  let next: number | null = null;
  for (const r of rules) {
    if (!r.enabled) continue;
    for (const t of [r.startsAt, r.endsAt]) if (t !== null && t > now && (next === null || t < next)) next = t;
  }
  return next;
}

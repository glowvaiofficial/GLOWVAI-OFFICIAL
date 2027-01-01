// The order rules the owner sets in the admin console (admin_config/orderRules): a minimum order value, a packaging fee and a
// handling fee, all 0 (= off) until the owner saves a value. Small orders are accepted (owner decision, 1 Jan 2027): below
// nudgeOrderValue the app only suggests adding more. No tax is added here: GlowVai is
// below the GST turnover limit for now.
//
// Safety for money: a fee is charged only when the client says it shows fees (header x-glowvai-fees: 1, sent by the current
// customer app). An older app or the website never shows a fee line, so it is not charged one (the amount shown is the
// amount charged). The minimum order value applies to every client because it only stops an order, it never adds money.

export interface OrderRules {
  minOrderValue: number;
  packagingFee: number;
  handlingFee: number;
  /** The app suggests adding items below this total. It never stops an order. 0 = no suggestion. */
  nudgeOrderValue: number;
}

export const DEFAULT_ORDER_RULES: OrderRules = { minOrderValue: 0, packagingFee: 0, handlingFee: 0, nudgeOrderValue: 199 };
export const NO_ORDER_RULES: OrderRules = { minOrderValue: 0, packagingFee: 0, handlingFee: 0, nudgeOrderValue: 0 };
export const FEES_HEADER = "x-glowvai-fees";
export const MAX_MIN_ORDER = 100_000;
export const MAX_FEE = 500;

const whole = (v: unknown, max: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n)) : 0;
};

/** The settings from the admin document: whole rupees, never negative, capped. A missing suggestion is the default; anything else missing or odd becomes 0. */
export function cleanOrderRules(doc: Record<string, unknown> | null | undefined): OrderRules {
  const d = doc ?? {};
  return { minOrderValue: whole(d.minOrderValue ?? DEFAULT_ORDER_RULES.minOrderValue, MAX_MIN_ORDER), packagingFee: whole(d.packagingFee, MAX_FEE), handlingFee: whole(d.handlingFee, MAX_FEE), nudgeOrderValue: whole(d.nudgeOrderValue ?? DEFAULT_ORDER_RULES.nudgeOrderValue, MAX_MIN_ORDER) };
}

/** True when the request comes from a client that shows fee lines. */
export const clientShowsFees = (headers: { get(name: string): string | null }): boolean => (headers.get(FEES_HEADER) ?? "").trim() === "1";

/** The fees to add to this order: none unless the client shows them. */
export function feesFor(rules: OrderRules, clientShows: boolean): { packaging: number; handling: number } {
  return clientShows ? { packaging: rules.packagingFee, handling: rules.handlingFee } : { packaging: 0, handling: 0 };
}

/** How many rupees of items are missing to reach the minimum, or 0 when the order meets it (or there is no minimum). */
export const shortOfMinimum = (rules: OrderRules, itemTotal: number): number => (rules.minOrderValue > 0 ? Math.max(0, rules.minOrderValue - itemTotal) : 0);

export function belowMinimumMessage(rules: OrderRules, itemTotal: number): string {
  const short = shortOfMinimum(rules, itemTotal);
  return `Orders start at \u20B9${rules.minOrderValue}. Add \u20B9${short} more to place this order.`;
}

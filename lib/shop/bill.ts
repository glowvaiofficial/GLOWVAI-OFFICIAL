// The bill rules the owner sets in the admin (admin_config/billRules), and the bill they give. Pure.
//
// One delivery fee, free from an amount; no discount of any kind on a small order; a first-order discount. A customer is only
// charged what their screen showed: the app sends the rules it shows (x-glowvai-bill: 700/50/250/50). Without the header the
// order is an older app's and keeps the older rules; with other rules than today's it is refused and the app shows the new bill.

export interface BillRules {
  /** Items after discounts from this amount up are delivered free. */
  freeDeliveryFrom: number;
  /** The one fee below that amount. */
  deliveryFee: number;
  /** An order whose items come to less than this before any discount gets no discount at all. */
  noDiscountBelow: number;
  /** Taken off a customer's first order. */
  firstOrderDiscount: number;
}

export const DEFAULT_BILL_RULES: BillRules = { freeDeliveryFrom: 700, deliveryFee: 50, noDiscountBelow: 250, firstOrderDiscount: 50 };
export const BILL_HEADER = "x-glowvai-bill";
export const BILL_CHANGED_MESSAGE = "The delivery fee or an offer has just changed. Check the new total, then place the order again.";
const MAX = { freeDeliveryFrom: 100_000, deliveryFee: 500, noDiscountBelow: 100_000, firstOrderDiscount: 1000 } as const;
const KEYS = Object.keys(DEFAULT_BILL_RULES) as (keyof BillRules)[];

/** The saved rules: whole rupees within limits. A missing or odd value is the default, never 0. */
export function cleanBillRules(doc: Record<string, unknown> | null | undefined): BillRules {
  const out = { ...DEFAULT_BILL_RULES };
  for (const k of KEYS) {
    const v = doc?.[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.min(MAX[k], Math.round(v));
  }
  return out;
}

export const billSignature = (r: BillRules): string => KEYS.map((k) => r[k]).join("/");

/** The rules the client says it shows, or null for a client that does not know them. */
export function billShownBy(headers: { get(name: string): string | null }): string | null {
  const v = (headers.get(BILL_HEADER) ?? "").trim();
  return /^\d{1,6}(\/\d{1,6}){3}$/.test(v) ? v : null;
}

/** `listTotal`: the items at their normal prices, before any discount. */
export const discountsAllowed = (r: BillRules, listTotal: number): boolean => listTotal >= r.noDiscountBelow;

/** `itemsAfterDiscounts`: without the delivery fee and the Bharosa fee. */
export const billDeliveryFee = (r: BillRules, itemsAfterDiscounts: number): number => (itemsAfterDiscounts >= r.freeDeliveryFrom ? 0 : r.deliveryFee);

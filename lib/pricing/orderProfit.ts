// The profit record kept for every order at the moment it is placed: orderProfit/{orderId}. It holds the cost settings of
// that moment, so changing a cost later never changes an old order. Read only by the admin console: never put any of this in
// the order document or in an answer to the customer, store or rider app.
import { computeProfit, type ProfitLine, type ProfitResult, type ProfitSettings } from "./profit";

export const ORDER_PROFIT_COLLECTION = "orderProfit";
type Doc = Record<string, unknown>;

export interface OrderProfitRecord {
  orderId: string;
  createdAt: number;
  updatedAt: number;
  couponCode: string | null;
  offerId: string | null;
  online: boolean;
  lines: (ProfitLine & { name: string; category: string; listPrice: number; discountPercent: number; discountId: string | null })[];
  coupon: number;
  coins: number;
  fees: number;
  /** Only the costs this order used: its own products' overrides, and every store's, since the store is chosen later. */
  settings: ProfitSettings;
  /** Worked out before a store took the order. The admin applies that store's own % (from `settings`) when it has one. */
  result: ProfitResult;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function orderProfitRecord(input: {
  orderId: string;
  createdAt: number;
  now: number;
  items: Doc[];
  categoryOf: (productId: string) => string;
  pricing: Doc;
  couponCode: string | null;
  offerId: string | null;
  online: boolean;
  settings: ProfitSettings;
}): OrderProfitRecord {
  const lines = input.items.map((it) => ({
    productId: String(it.productId ?? ""),
    name: String(it.productName ?? it.title ?? "").slice(0, 120),
    category: input.categoryOf(String(it.productId ?? "")),
    quantity: num(it.quantity),
    mrp: num(it.mrp) || num(it.listPrice) || num(it.unitPrice),
    listPrice: num(it.listPrice) || num(it.unitPrice),
    paid: num(it.totalPrice),
    discountPercent: num(it.discountPercent),
    discountId: typeof it.discountId === "string" ? it.discountId : null,
  }));
  const p = input.pricing;
  const fees = num(p.deliveryFee) + num(p.bharosaFee) + num(p.packagingFee) + num(p.handlingFee);
  const own = Object.fromEntries(Object.entries(input.settings.productOverrides).filter(([id]) => lines.some((l) => l.productId === id)));
  const settings = { ...input.settings, productOverrides: own };
  const coupon = num(p.discountAmount);
  const coins = num(p.coinsRedeemed);
  return {
    orderId: input.orderId, createdAt: input.createdAt, updatedAt: input.now, couponCode: input.couponCode, offerId: input.offerId, online: input.online,
    lines, coupon, coins, fees, settings,
    result: computeProfit({ lines, coupon, coins, fees, online: input.online }, settings),
  };
}

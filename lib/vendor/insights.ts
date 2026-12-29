// Read-only store insights for the vendor app: restock suggestions, what sold out, and the admin offers that touch this
// store's products. Pure functions, no server imports, so the tests run them directly. Nothing here predicts anything:
// every figure is counted from this store's own delivered orders (last 30 days) and its own inventory rows.
import { orderItems } from "./orders";
import { readOffer, offerSentence, type Offer } from "../shop/offers";

type Doc = Record<string, unknown>;

export const INSIGHT_DAYS = 30;
export const INSIGHT_ORDER_LIMIT = 500;
export const INSIGHT_INVENTORY_LIMIT = 500;
export const INSIGHT_CACHE_MS = 2 * 60_000;
export const MIN_ORDERS_NEEDED = 5;
export const FAST_MIN_SOLD = 3;
export const FAST_MAX_DAYS_COVER = 7;
export const RECOMMENDATION_MAX = 20;
/** No inventory row stores a reorder level, so every product uses this one. */
export const DEFAULT_RESTOCK_THRESHOLD = 5;
export const OFFERS_MAX = 50;
const DAY_MS = 86_400_000;

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const msOf = (v: unknown): number => {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  if (typeof v === "string" && v.trim()) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  }
  return 0;
};

export interface InventoryRow {
  /** Document id: the product id, or "productId::variantId" for an option line. */
  id: string;
  productId: string;
  stock: number;
}

/** Reads one stored inventory document. A row with no product id falls back to the part of its id before "::". */
export function inventoryRow(id: string, d: Doc): InventoryRow {
  const productId = str(d.productId) || id.split("::")[0] || id;
  const stock = typeof d.stock === "number" && Number.isFinite(d.stock) ? Math.max(0, Math.floor(d.stock)) : 0;
  return { id, productId, stock };
}

export interface SoldProduct {
  productId: string;
  name: string;
  soldLast30: number;
}

export interface SalesWindow {
  ordersConsidered: number;
  truncated: boolean;
  sold: Map<string, { name: string; qty: number }>;
}

/** Units sold per product in this store's DELIVERED orders from the last 30 days. Other stores' orders are ignored. */
export function salesWindow(orders: Doc[], opts: { uid: string; now: number; rawCount?: number }): SalesWindow {
  const from = opts.now - INSIGHT_DAYS * DAY_MS;
  const seen = new Set<string>();
  const sold = new Map<string, { name: string; qty: number }>();
  let considered = 0;
  for (const o of orders) {
    if (str(o.vendorUid) !== opts.uid || str(o.status).toUpperCase() !== "DELIVERED") continue;
    const id = str(o.orderId) || str(o.id);
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    const when = msOf(o.deliveredAt) || msOf(o.createdAt);
    if (when < from || when > opts.now) continue;
    considered++;
    for (const it of orderItems(o)) {
      if (!it.productId || it.quantity <= 0) continue;
      const prev = sold.get(it.productId);
      sold.set(it.productId, { name: prev?.name || it.title || it.productId, qty: (prev?.qty ?? 0) + it.quantity });
    }
  }
  return { ordersConsidered: considered, truncated: (opts.rawCount ?? orders.length) >= INSIGHT_ORDER_LIMIT, sold };
}

/** Total stock per product (all of its lines added up), for products that have at least one inventory row. */
export function stockByProduct(rows: InventoryRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.productId, (m.get(r.productId) ?? 0) + r.stock);
  return m;
}

const bySoldThenName = (a: { soldLast30: number; name: string }, b: { soldLast30: number; name: string }) =>
  b.soldLast30 - a.soldLast30 || a.name.localeCompare(b.name);

export interface Recommendations {
  ordersConsidered: number;
  truncated: boolean;
  enoughHistory: boolean;
  minOrdersNeeded: number;
  fastLowStock: { productId: string; name: string; soldLast30: number; stock: number; daysCover: number }[];
  soldBeforeUnavailable: { productId: string; name: string; soldLast30: number; stock: number | null; reason: "out_of_stock" | "not_listed" }[];
}

export function computeRecommendations(input: { window: SalesWindow; inventory: InventoryRow[]; names?: Map<string, string> }): Recommendations {
  const { window: w } = input;
  const stock = stockByProduct(input.inventory);
  const nameOf = (id: string, fallback: string) => input.names?.get(id) || fallback || id;
  const fast: Recommendations["fastLowStock"] = [];
  const gone: Recommendations["soldBeforeUnavailable"] = [];
  for (const [productId, s] of w.sold) {
    const name = nameOf(productId, s.name);
    const have = stock.get(productId);
    if (have === undefined) {
      gone.push({ productId, name, soldLast30: s.qty, stock: null, reason: "not_listed" });
    } else if (have === 0) {
      gone.push({ productId, name, soldLast30: s.qty, stock: 0, reason: "out_of_stock" });
    } else if (s.qty >= FAST_MIN_SOLD) {
      const daysCover = Math.round((have / (s.qty / INSIGHT_DAYS)) * 10) / 10;
      if (have / (s.qty / INSIGHT_DAYS) < FAST_MAX_DAYS_COVER) fast.push({ productId, name, soldLast30: s.qty, stock: have, daysCover });
    }
  }
  const sort = <T extends { soldLast30: number; name: string }>(l: T[]) => l.sort(bySoldThenName).slice(0, RECOMMENDATION_MAX);
  return {
    ordersConsidered: w.ordersConsidered,
    truncated: w.truncated,
    enoughHistory: w.ordersConsidered >= MIN_ORDERS_NEEDED,
    minOrdersNeeded: MIN_ORDERS_NEEDED,
    fastLowStock: sort(fast),
    soldBeforeUnavailable: sort(gone),
  };
}

export interface RestockItem {
  productId: string;
  name: string;
  stock: number;
  threshold: number;
  soldLast30: number;
}

/** Products whose total stock is at or below the threshold, lowest stock first, then best sellers first. */
export function computeRestock(input: { window: SalesWindow; inventory: InventoryRow[]; names?: Map<string, string>; threshold?: number }): RestockItem[] {
  const threshold = input.threshold ?? DEFAULT_RESTOCK_THRESHOLD;
  const items: RestockItem[] = [];
  for (const [productId, stock] of stockByProduct(input.inventory)) {
    if (stock > threshold) continue;
    const s = input.window.sold.get(productId);
    items.push({ productId, name: input.names?.get(productId) || s?.name || productId, stock, threshold, soldLast30: s?.qty ?? 0 });
  }
  return items.sort((a, b) => a.stock - b.stock || b.soldLast30 - a.soldLast30 || a.name.localeCompare(b.name));
}

export interface VendorOffer {
  id: string;
  type: "COUPON" | "PROMO";
  title: string;
  description: string;
  code: string | null;
  validUntil: string | null;
  appliesToAllProducts: boolean;
  yourProducts: { productId: string; name: string }[];
}

/** True when the admin has it switched on, it has started and it has not ended. */
export const offerIsActive = (o: Offer, now: number): boolean =>
  o.enabled && (o.startsAt === null || now >= o.startsAt) && (o.endsAt === null || now < o.endsAt);

/**
 * Active admin offers, with this store's products each one covers. `products` maps each of this store's product ids to its
 * name and catalogue category. Only customer-facing facts are returned: no limits, usage or admin notes.
 */
export function computeOffers(input: { offers: { id: string; data: unknown }[]; products: Map<string, { name: string; category: string }>; now: number }): VendorOffer[] {
  const out: VendorOffer[] = [];
  for (const raw of input.offers) {
    const offer = readOffer(raw.id, raw.data);
    if (!offer || !offerIsActive(offer, input.now)) continue;
    // Codes for chosen customers, and codes kept off the public list, are not shown to stores.
    if ((offer.customers ?? []).length > 0 || offer.listed === false) continue;
    const products = offer.productIds ?? [];
    const categories = offer.categories ?? [];
    const all = offer.category === null && products.length + categories.length === 0;
    const yourProducts = all
      ? []
      : [...input.products.entries()]
          .filter(([id, p]) => (offer.category !== null ? p.category === offer.category : products.includes(id) || categories.includes(p.category)))
          .map(([productId, p]) => ({ productId, name: p.name }))
          .sort((a, b) => a.name.localeCompare(b.name));
    out.push({
      id: offer.id,
      type: offer.automatic ? "PROMO" : "COUPON",
      title: offer.name,
      description: offerSentence(offer),
      code: offer.automatic ? null : offer.code,
      validUntil: offer.endsAt === null ? null : new Date(offer.endsAt).toISOString(),
      appliesToAllProducts: all,
      yourProducts,
    });
  }
  out.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return out.slice(0, OFFERS_MAX);
}

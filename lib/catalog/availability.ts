// Stage 6 (shop side): can a customer at this pincode get these products from a nearby store right now?
//
// A product is available when at least one store that could be offered an order to that pincode has the product (or the
// chosen option) on its shelf: stock above 0 and the line not paused. "Could be offered" is the order-offer rule itself:
// offerBlock() in lib/vendor/orders.ts is called, not copied, so the two can never drift apart.
//
// Privacy: the result says only available yes/no and a coarse reason. No store id, name, stock count or "which store".
// Never blocks shopping: any failure answers "available" for everything and sets degraded.
import { missingStock, neededStock, offerBlock } from "../vendor/orders";
import type { OperatingVendor } from "../vendor/state";
import { isShopOpen } from "../shop/slots";
import { PRODUCT_ID_PATTERN, VARIANT_ID_PATTERN, lineKeyOf } from "../shop/variants";

export const MAX_AVAILABILITY_PRODUCTS = 40;
export const MAX_AVAILABILITY_BODY_BYTES = 4096;
/** Stores read per pincode. More stores than this serve one pincode only in a very dense area; the rest are ignored. */
export const MAX_STORES_PER_PINCODE = 20;
export const AVAILABILITY_CACHE_MS = 30_000;
const CACHE_MAX_ENTRIES = 200;

export type UnavailableReason = "NO_STORE_NEARBY" | "OUT_OF_STOCK";
export interface ItemAvailability {
  available: boolean;
  reason?: UnavailableReason;
}
export interface AvailabilityResult {
  items: Record<string, ItemAvailability>;
  degraded?: true;
}

export interface AvailabilityInput {
  pincode: string;
  productIds: string[];
  variantIds: Record<string, string>;
}

export function parseAvailabilityRequest(body: unknown): { ok: true; value: AvailabilityInput } | { ok: false; error: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Send the pincode and products." };
  const b = body as Record<string, unknown>;
  const pincode = typeof b.pincode === "string" ? b.pincode.trim() : "";
  if (!/^\d{6}$/.test(pincode)) return { ok: false, error: "Enter a 6-digit pincode." };
  if (!Array.isArray(b.productIds) || b.productIds.length === 0) return { ok: false, error: "Send the product ids." };
  if (b.productIds.length > MAX_AVAILABILITY_PRODUCTS) return { ok: false, error: `Send up to ${MAX_AVAILABILITY_PRODUCTS} products.` };
  const productIds: string[] = [];
  for (const raw of b.productIds) {
    if (typeof raw !== "string" || !PRODUCT_ID_PATTERN.test(raw)) return { ok: false, error: "A product id is not valid." };
    if (!productIds.includes(raw)) productIds.push(raw);
  }
  const variantIds: Record<string, string> = {};
  if (b.variantIds !== undefined && b.variantIds !== null) {
    if (typeof b.variantIds !== "object" || Array.isArray(b.variantIds)) return { ok: false, error: "variantIds must be an object." };
    for (const [pid, vid] of Object.entries(b.variantIds as Record<string, unknown>)) {
      if (!productIds.includes(pid)) continue;
      if (typeof vid !== "string" || !VARIANT_ID_PATTERN.test(vid)) return { ok: false, error: "An option id is not valid." };
      variantIds[pid] = vid;
    }
  }
  return { ok: true, value: { pincode, productIds, variantIds } };
}

/** At night stores switch off, but an order placed then goes to them in the morning: their switch counts as on until they open.
 *  `waits`: the client shows the live delivery promise, so an order waits for a store that is off by day too. */
const asOpen = (vendor: OperatingVendor, now: number, waits = false): OperatingVendor => ((isShopOpen(now) && !waits) || vendor.isOnline ? vendor : { ...vendor, isOnline: true });

/**
 * Can this store take a fresh order to `pincode` right now? The real offer rule on a synthetic order: approved, switched
 * on, and serving the pincode. The switch alone says open or closed, not opening hours and not when its app was last seen.
 */
export function storeCanServe(vendor: OperatingVendor, pincode: string, now: number, waits = false): boolean {
  const order = { status: "PLACED", createdAt: now, shippingAddress: { pincode } };
  return offerBlock(order, asOpen(vendor, now, waits), now) === null;
}

export interface StockEntry {
  exists: boolean;
  stock: number;
  isAvailable: boolean;
}

export interface AvailabilityReader {
  /** Stores whose application lists the pincode (at most MAX_STORES_PER_PINCODE), as the order offer sees them. `fresh` skips the short vendor cache. */
  storesServing(pincode: string, opts?: { fresh?: boolean }): Promise<OperatingVendor[]>;
  /** Option ids per product, for products that have options. Missing product: no entry. */
  optionIds(productIds: string[]): Promise<Map<string, string[]>>;
  /** One store's stock lines for the given line keys. */
  stockLines(uid: string, keys: string[]): Promise<Map<string, StockEntry>>;
}

const inStock = (e: StockEntry | undefined) => !!e && e.exists && e.isAvailable && Math.floor(e.stock) > 0;

/** Pure-ish core (reads only through `reader`). Throws on read errors; callers use availabilityFor for fail-open. */
export async function computeAvailability(reader: AvailabilityReader, input: AvailabilityInput, now: number, waits = false): Promise<AvailabilityResult> {
  const stores = (await reader.storesServing(input.pincode)).slice(0, MAX_STORES_PER_PINCODE).filter((s) => storeCanServe(s, input.pincode, now, waits));
  const items: Record<string, ItemAvailability> = {};
  if (stores.length === 0) {
    for (const id of input.productIds) items[id] = { available: false, reason: "NO_STORE_NEARBY" };
    return { items };
  }
  // Which line keys count for each product: the chosen option, else every option of the product, else the product itself.
  const needsOptions = input.productIds.filter((id) => !input.variantIds[id]);
  const options = needsOptions.length ? await reader.optionIds(needsOptions) : new Map<string, string[]>();
  const keysOf = new Map<string, string[]>();
  for (const id of input.productIds) {
    const chosen = input.variantIds[id];
    const opts = options.get(id) ?? [];
    keysOf.set(id, chosen ? [lineKeyOf(id, chosen)] : opts.length ? opts.map((o) => lineKeyOf(id, o)) : [id]);
  }
  const allKeys = [...new Set([...keysOf.values()].flat())];
  const lines = await Promise.all(stores.map((s) => reader.stockLines(s.uid, allKeys)));
  for (const id of input.productIds) {
    const keys = keysOf.get(id)!;
    const ok = lines.some((l) => keys.some((k) => inStock(l.get(k))));
    items[id] = ok ? { available: true } : { available: false, reason: "OUT_OF_STOCK" };
  }
  return { items };
}

export const UNAVAILABLE_NEARBY_MESSAGE = "Some items are unavailable near you right now. Remove them or try again later.";

/**
 * Checked when an order is placed: can ONE open store fill the whole order? One store accepts the whole order, so this is
 * the same rule as ordersWithStock (missingStock on the store's shelf, quantities included). Returns [] when a store can,
 * else the products the closest store lacks: without them that store could take the order. Never cached. Never throws:
 * [] (let the order through) when something cannot be read, or when the pincode has more stores than are read here.
 */
export async function nearbyShortfall(reader: AvailabilityReader, order: Record<string, unknown>, pincode: string, now: number, waits = false): Promise<string[]> {
  try {
    const needed = neededStock(order);
    if (needed.size === 0) return [];
    const serving = await reader.storesServing(pincode, { fresh: true });
    // The offer rule on a fresh order. A store that already declined this order (items being added to it) does not count.
    const offered = { status: "PLACED", createdAt: now, shippingAddress: { pincode }, dispatch: order.dispatch };
    const stores = serving.filter((s) => offerBlock(offered, asOpen(s, now, waits), now) === null);
    let closest = [...new Set([...needed.values()].map((n) => n.productId))];
    const shelves = await Promise.all(stores.map((s) => reader.stockLines(s.uid, [...needed.keys()])));
    for (const shelf of shelves) {
      const missing = [...new Set(missingStock(order, [...shelf].map(([key, e]) => ({ productId: key, ...e }))).map((m) => m.productId))];
      if (missing.length === 0) return [];
      if (missing.length < closest.length) closest = missing;
    }
    return serving.length >= MAX_STORES_PER_PINCODE ? [] : closest;
  } catch (err) {
    console.error("[availability] order check failed; allowing the order", (err as { code?: string })?.code ?? "UNKNOWN");
    return [];
  }
}

/** Does this store have everything in the order on its shelf? */
export async function canFill(reader: AvailabilityReader, uid: string, order: Record<string, unknown>): Promise<boolean> {
  const shelf = await reader.stockLines(uid, [...neededStock(order).keys()]);
  return missingStock(order, [...shelf].map(([key, e]) => ({ productId: key, ...e }))).length === 0;
}

/** Everything available, flagged degraded. Used when anything goes wrong: shopping is never blocked by this check. */
export function failOpen(input: AvailabilityInput): AvailabilityResult {
  const items: Record<string, ItemAvailability> = {};
  for (const id of input.productIds) items[id] = { available: true };
  return { items, degraded: true };
}

const cache = new Map<string, { at: number; result: AvailabilityResult }>();
export const resetAvailabilityCache = () => cache.clear();
const cacheKey = (i: AvailabilityInput) => `${i.pincode}|${[...i.productIds].sort().map((p) => (i.variantIds[p] ? `${p}::${i.variantIds[p]}` : p)).join(",")}`;

/** Cached 30 s per pincode and product set, and never from before `notBefore` (stock was saved then). Never throws. */
export async function availabilityFor(reader: AvailabilityReader, input: AvailabilityInput, now = Date.now(), waits = false, notBefore = 0): Promise<AvailabilityResult> {
  const key = `${waits ? "w|" : ""}${cacheKey(input)}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < AVAILABILITY_CACHE_MS && hit.at > notBefore) return hit.result;
  try {
    const fresh: AvailabilityReader = notBefore > 0 ? { storesServing: (p) => reader.storesServing(p, { fresh: true }), optionIds: (ids) => reader.optionIds(ids), stockLines: (u, k) => reader.stockLines(u, k) } : reader;
    const result = await computeAvailability(fresh, input, now, waits);
    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: now, result });
    return result;
  } catch {
    return failOpen(input);
  }
}

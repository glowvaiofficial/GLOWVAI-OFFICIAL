// "Add items to this order". Pure rules. An order can take more items only while it is still cash on delivery and no
// store has accepted it yet (status PLACED, no store chosen): after that the store has started picking and the pick list
// must not change. The added items are priced and stocked from the live catalogue exactly like a new order; the order's
// coupon, coins, tip and fees stay as they were, and the delivery fee is worked out again from the new item total.
import { lineKeyOf } from "./variants";

export const ADD_MAX_LINES = 20;
export const ADD_MAX_QTY = 10;

export type AddVerdict = { ok: true } | { ok: false; code: "NOT_COD" | "TOO_LATE" | "SUBSCRIPTION"; error: string };

export function canAddItems(order: Record<string, unknown> | null | undefined): AddVerdict {
  if (!order) return { ok: false, code: "TOO_LATE", error: "Order not found." };
  if (order.subscriptionId) return { ok: false, code: "SUBSCRIPTION", error: "Subscription orders cannot be changed." };
  const method = String((order.payment as { method?: unknown } | undefined)?.method ?? "");
  if (method !== "COD") return { ok: false, code: "NOT_COD", error: "Items can be added to cash on delivery orders. Place a new order for these items." };
  const open = order.status === "PLACED" && !order.vendorId && (order.vendorStatus === undefined || order.vendorStatus === "PENDING");
  if (!open) return { ok: false, code: "TOO_LATE", error: "A store has already started on this order, so items can no longer be added. Place a new order for these items." };
  return { ok: true };
}

type Item = Record<string, unknown>;

const keyOf = (it: Item) => lineKeyOf(String(it.productId), typeof it.variantId === "string" && it.variantId ? it.variantId : null);

// A line in a flash sale costs less than its unit price times the quantity, so its own total is what counts.
const totalOf = (it: Item): number => (Number.isFinite(Number(it.totalPrice ?? NaN)) ? Number(it.totalPrice) : Number(it.unitPrice) * Number(it.quantity));

/** The order's items plus the new ones. The same product (and variant) adds to the existing line. */
export function mergeItems(existing: Item[], added: Item[]): { ok: true; items: Item[] } | { ok: false; error: string } {
  const out = existing.map((it) => ({ ...it }));
  for (const add of added) {
    const at = out.findIndex((it) => keyOf(it) === keyOf(add));
    if (at >= 0) {
      const quantity = Number(out[at].quantity) + Number(add.quantity);
      if (Number(out[at].unitPrice) !== Number(add.unitPrice)) return { ok: false, error: "The price of this item has changed since your order. Place a new order for it." };
      if (quantity > ADD_MAX_QTY) return { ok: false, error: `You can order up to ${ADD_MAX_QTY} of one item.` };
      out[at] = { ...out[at], quantity, totalPrice: totalOf(out[at]) + totalOf(add) };
    } else {
      out.push({ ...add });
    }
  }
  if (out.length > ADD_MAX_LINES) return { ok: false, error: `An order can hold up to ${ADD_MAX_LINES} different items.` };
  return { ok: true, items: out };
}

interface Reservation {
  platform?: Array<{ productId: string; quantity: number }>;
  variants?: Array<{ productId: string; variantId: string; quantity: number }>;
  releasedAt?: unknown;
  [k: string]: unknown;
}

/** The stock reservation with the new units added, one line per product (and per variant), so a later release gives back the right total. */
export function mergeReservation(old: unknown, add: { platform: Array<{ productId: string; quantity: number }>; variants: Array<{ productId: string; variantId: string; quantity: number }> }): Reservation {
  const r = ((old && typeof old === "object" ? old : {}) as Reservation);
  const platform = new Map<string, number>();
  for (const p of [...(Array.isArray(r.platform) ? r.platform : []), ...add.platform]) platform.set(p.productId, (platform.get(p.productId) ?? 0) + Number(p.quantity));
  const variants = new Map<string, { productId: string; variantId: string; quantity: number }>();
  for (const v of [...(Array.isArray(r.variants) ? r.variants : []), ...add.variants]) {
    const k = `${v.productId}::${v.variantId}`;
    variants.set(k, { productId: v.productId, variantId: v.variantId, quantity: (variants.get(k)?.quantity ?? 0) + Number(v.quantity) });
  }
  return { ...r, platform: [...platform].map(([productId, quantity]) => ({ productId, quantity })), variants: [...variants.values()], releasedAt: r.releasedAt ?? null };
}

export interface Pricing {
  subtotal: number;
  itemTotal: number;
  deliveryFee: number;
  discountAmount: number;
  tip: number;
  coinsRedeemed: number;
  packagingFee?: number;
  handlingFee?: number;
  bharosaFee?: number;
  grandTotal: number;
  [k: string]: unknown;
}

/** The pricing after adding `addedTotal` rupees of items. Coupon, coins, tip and fees are unchanged; the delivery fee is recomputed. */
export function repriced(p: Pricing, addedTotal: number, deliveryFeeFor: (itemTotal: number) => number): Pricing {
  const subtotal = Number(p.subtotal) + addedTotal;
  const deliveryFee = deliveryFeeFor(subtotal);
  const grandTotal = subtotal - Number(p.discountAmount) + deliveryFee + Number(p.tip) - Number(p.coinsRedeemed) - Number(p.moneyUsed ?? 0) + Number(p.bharosaFee ?? 0) + Number(p.packagingFee ?? 0) + Number(p.handlingFee ?? 0);
  return { ...p, subtotal, itemTotal: subtotal, deliveryFee, grandTotal };
}

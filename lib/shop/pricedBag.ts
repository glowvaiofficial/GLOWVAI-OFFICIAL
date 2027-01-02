// A bag priced the way the order prices it: catalogue price, product discount, flash sale. Used by the cart quote and the
// coupon list.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { applyFlashSales } from "./flashPricing";
import { discountsAllowed, type BillRules } from "./bill";
import type { OfferLine } from "./offers";
import { discountRules } from "./pricingStore";
import { orderItemFor, type CartLine, type ProductDoc } from "./variants";

export type PricedBag =
  | { ok: true; lines: OfferLine[]; subtotal: number; /** False when the order is too small for any discount. */ discountsAllowed: boolean; flashSavings: number; items: { productId: string; variantId: string | null; unitPrice: number; listPrice: number; mrp: number }[] }
  | { ok: false; status: number; error: string };

/** The bag at its normal prices, before any discount. A line that cannot be sold counts 0: it is refused later with its own message. */
export const listTotalOf = (cart: CartLine[], products: ReadonlyMap<string, ProductDoc | undefined>): number =>
  cart.reduce((sum, line) => {
    const item = orderItemFor(products.get(line.productId), line);
    return sum + (item.ok ? Number(item.item.totalPrice) : 0);
  }, 0);

/** A line outside every flash sale. */
export const withoutFlash = <T extends object>(line: T) => ({ ...line, flashSaleId: null, flashUnits: 0, flashUnitPrice: null });

export async function priceBag(store: Firestore, cart: CartLine[], uid: string | null, now: number, bill: BillRules | null = null): Promise<PricedBag> {
  const ids = [...new Set(cart.map((l) => l.productId))];
  const [rules, snaps] = await Promise.all([discountRules(store, now), ids.length ? store.getAll(...ids.map((id) => store.collection("products").doc(id))) : []]);
  const products = new Map(snaps.map((s) => [s.id, s.data() as ProductDoc | undefined]));
  const allowed = !bill || discountsAllowed(bill, listTotalOf(cart, products));
  const built: Record<string, unknown>[] = [];
  const categories: string[] = [];
  for (const line of cart) {
    const product = products.get(line.productId);
    const item = orderItemFor(product, line, { rules: allowed ? rules : [], now });
    if (!item.ok) return { ok: false, status: item.status, error: item.error };
    built.push(item.item);
    categories.push(String(product?.category ?? ""));
  }
  // Flash sales first, so the offers and the total use the same prices the order will use.
  const plain = built.map((it) => ({ productId: String(it.productId), quantity: Number(it.quantity), unitPrice: Number(it.unitPrice), totalPrice: Number(it.totalPrice), ...(it.listPrice ? { listPrice: Number(it.listPrice) } : {}) }));
  const flashed = allowed ? await applyFlashSales(store, plain, uid, now) : plain.map(withoutFlash);
  const lines = built.map((it, i) => ({ productId: String(it.productId), category: categories[i], total: flashed[i].totalPrice, discounted: Boolean(it.discountId || flashed[i].flashSaleId) }));
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  return {
    ok: true,
    lines,
    subtotal,
    discountsAllowed: allowed,
    flashSavings: built.reduce((s, it) => s + Number(it.totalPrice), 0) - subtotal,
    items: built.map((it) => ({
      productId: String(it.productId), variantId: (it.variantId as string | null) ?? null, unitPrice: Number(it.unitPrice),
      listPrice: Number(it.listPrice ?? it.unitPrice), mrp: Number(it.mrp ?? it.listPrice ?? it.unitPrice),
    })),
  };
}

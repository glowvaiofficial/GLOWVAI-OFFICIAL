// A bag priced the way the order prices it: catalogue price, product discount, flash sale. Used by the cart quote and the
// coupon list.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { applyFlashSales } from "./flashPricing";
import type { OfferLine } from "./offers";
import { discountRules } from "./pricingStore";
import { orderItemFor, type CartLine, type ProductDoc } from "./variants";

export type PricedBag =
  | { ok: true; lines: OfferLine[]; subtotal: number; flashSavings: number; items: { productId: string; variantId: string | null; unitPrice: number; listPrice: number; mrp: number }[] }
  | { ok: false; status: number; error: string };

export async function priceBag(store: Firestore, cart: CartLine[], uid: string | null, now: number): Promise<PricedBag> {
  const ids = [...new Set(cart.map((l) => l.productId))];
  const [rules, snaps] = await Promise.all([discountRules(store, now), ids.length ? store.getAll(...ids.map((id) => store.collection("products").doc(id))) : []]);
  const built: Record<string, unknown>[] = [];
  const categories: string[] = [];
  for (const line of cart) {
    const product = snaps.find((s) => s.id === line.productId)?.data() as ProductDoc | undefined;
    const item = orderItemFor(product, line, { rules, now });
    if (!item.ok) return { ok: false, status: item.status, error: item.error };
    built.push(item.item);
    categories.push(String(product?.category ?? ""));
  }
  // Flash sales first, so the offers and the total use the same prices the order will use.
  const flashed = await applyFlashSales(
    store,
    built.map((it) => ({ productId: String(it.productId), quantity: Number(it.quantity), unitPrice: Number(it.unitPrice), totalPrice: Number(it.totalPrice), ...(it.listPrice ? { listPrice: Number(it.listPrice) } : {}) })),
    uid,
    now,
  );
  const lines = built.map((it, i) => ({ productId: String(it.productId), category: categories[i], total: flashed[i].totalPrice, discounted: Boolean(it.discountId || flashed[i].flashSaleId) }));
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  return {
    ok: true,
    lines,
    subtotal,
    flashSavings: built.reduce((s, it) => s + Number(it.totalPrice), 0) - subtotal,
    items: built.map((it) => ({
      productId: String(it.productId), variantId: (it.variantId as string | null) ?? null, unitPrice: Number(it.unitPrice),
      listPrice: Number(it.listPrice ?? it.unitPrice), mrp: Number(it.mrp ?? it.listPrice ?? it.unitPrice),
    })),
  };
}

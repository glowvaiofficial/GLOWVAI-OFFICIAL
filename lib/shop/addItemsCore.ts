import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { deliveryFeeFor, OLD_FREE_DELIVERY_ABOVE } from "@/glowvai-app/shared/pricing-rules.mjs";
import { readProductStock, writeStockChanges } from "./platformStockTx";
import { writeVariantStockChanges } from "./variantStockTx";
import { orderItemFor, orderReservationFor, planOrderStock, type CartLine, type ProductDoc } from "./variants";
import { billDeliveryFee, cleanBillRules, discountsAllowed } from "./bill";
import { listTotalOf } from "./pricedBag";
import { discountRulesTx, profitSettings } from "./pricingStore";
import { ORDER_PROFIT_COLLECTION, orderProfitRecord, type OrderProfitRecord } from "@/lib/pricing/orderProfit";
import { canAddItems, mergeItems, mergeReservation, repriced, type Pricing } from "./addItems";
import { OrderBlocked } from "./orderCore";
import { UNAVAILABLE_NEARBY_MESSAGE, nearbyShortfall, type AvailabilityReader } from "@/lib/catalog/availability";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";

export type AddItemsResult =
  | { ok: true; pricing: Pricing; items: Record<string, unknown>[]; replay: boolean }
  | { ok: false; status: number; code: string; error: string; unavailableProductIds?: string[] };

const KEEP_REQUESTS = 5;

/**
 * Adds lines to the customer's own order, in one transaction: the order is read again (it must still be open), the new
 * lines are priced and stocked from fresh product reads, stock is taken, and items, totals and reservation are updated
 * together. `requestId` makes a retry harmless: a request already applied returns the order as it is.
 */
export async function addItemsCore(store: Firestore, input: { uid: string; orderId: string; lines: CartLine[]; requestId: string; now?: number; availability?: AvailabilityReader }): Promise<AddItemsResult> {
  const now = input.now ?? Date.now();
  const fail = (status: number, code: string, error: string): AddItemsResult => ({ ok: false, status, code, error });
  const productIds = [...new Set(input.lines.map((l) => l.productId))];
  const ref = store.collection("orders").doc(input.orderId);
  // One store must be able to fill the order with the new items in it. Only looked at for an order that can still take items
  // and a request not applied yet; every other case is answered by the transaction below, as before.
  const before = (await ref.get()).data() as Record<string, unknown> | undefined;
  const applied = Array.isArray(before?.addItemRequests) && (before.addItemRequests as unknown[]).includes(input.requestId);
  if (before && before.userId === input.uid && !applied && canAddItems(before).ok) {
    const items = [...(Array.isArray(before.items) ? before.items : []), ...input.lines];
    const pincode = String((before.shippingAddress as { pincode?: unknown } | undefined)?.pincode ?? "").trim();
    const unavailableProductIds = await nearbyShortfall(input.availability ?? firestoreAvailabilityReader, { items, dispatch: before.dispatch }, pincode, now);
    if (unavailableProductIds.length > 0) return { ok: false, status: 409, code: "UNAVAILABLE_NEARBY", error: UNAVAILABLE_NEARBY_MESSAGE, unavailableProductIds };
  }
  const costs = await profitSettings(store, now);
  try {
    return await store.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const order = snap.data() as Record<string, unknown> | undefined;
      if (!snap.exists || !order || order.userId !== input.uid) return fail(404, "NOT_FOUND", "Order not found.");
      const done = Array.isArray(order.addItemRequests) ? (order.addItemRequests as string[]) : [];
      if (done.includes(input.requestId)) return { ok: true as const, pricing: order.pricing as Pricing, items: order.items as Record<string, unknown>[], replay: true };
      const verdict = canAddItems(order);
      if (!verdict.ok) return fail(409, verdict.code, verdict.error);

      const fresh = await readProductStock(tx, store, productIds);
      // The order keeps the bill rules it was placed with.
      const placed = (order.pricing as Pricing)?.bill;
      const bill = placed && typeof placed === "object" ? cleanBillRules(placed as Record<string, unknown>) : null;
      const before = ((order.items as Record<string, unknown>[]) ?? []).reduce((s, it) => s + Number(it.listPrice ?? it.unitPrice) * Number(it.quantity), 0);
      const withDiscounts = !bill || discountsAllowed(bill, before + listTotalOf(input.lines, fresh as unknown as ReadonlyMap<string, ProductDoc | undefined>));
      const rules = await discountRulesTx(tx, store);
      const discounts = { rules: withDiscounts ? rules : [], now };
      const profitRef = store.collection(ORDER_PROFIT_COLLECTION).doc(input.orderId);
      const profit = (await tx.get(profitRef)).data() as OrderProfitRecord | undefined;
      const added: Record<string, unknown>[] = [];
      for (const line of input.lines) {
        const built = orderItemFor(fresh.get(line.productId) as ProductDoc | undefined, line, discounts);
        if (!built.ok) return fail(409, "UNAVAILABLE", built.error);
        added.push(built.item);
      }
      const plan = planOrderStock(input.lines, fresh);
      if (!plan.ok) return fail(409, "OUT_OF_STOCK", plan.message);
      const merged = mergeItems((order.items as Record<string, unknown>[]) ?? [], added);
      if (!merged.ok) return fail(409, "TOO_MANY", merged.error);

      const addedTotal = added.reduce((s, it) => s + Number(it.totalPrice), 0);
      const shipping = order.shippingAddress as { area?: string; city?: string } | undefined;
      // The order keeps the free delivery limit it was placed with; older orders do not say, so they keep the old one.
      const freeAbove = Number((order.pricing as Pricing)?.freeDeliveryAbove) || OLD_FREE_DELIVERY_ABOVE;
      const pricing = repriced(order.pricing as Pricing, addedTotal, (itemTotal) => bill ? billDeliveryFee(bill, itemTotal - Number((order.pricing as Pricing).discountAmount)) : deliveryFeeFor({ itemTotal, area: shipping?.area || shipping?.city || "", freeAbove }));
      const addedReservation = orderReservationFor(plan);
      const reservation = mergeReservation(order.stockReservation, { platform: addedReservation.platform, variants: addedReservation.variants });

      writeStockChanges(tx, store, plan.decrements, now);
      writeVariantStockChanges(tx, store, plan.variantWrites, now);
      const events = Array.isArray(order.events) ? (order.events as unknown[]) : [];
      tx.update(ref, {
        items: merged.items,
        pricing,
        stockReservation: reservation,
        addItemRequests: [...done, input.requestId].slice(-KEEP_REQUESTS),
        itemsAddedAt: now,
        events: [...events, { at: now, actor: "Customer", event: `Added ${added.length === 1 ? "an item" : `${added.length} items`} to the order` }],
        updatedAt: now,
      });
      // The order's profit record follows its items, at the costs it was placed with.
      if (profit) {
        const categories = new Map(profit.lines.map((l) => [l.productId, l.category]));
        for (const line of input.lines) categories.set(line.productId, String((fresh.get(line.productId) as ProductDoc | undefined)?.category ?? ""));
        tx.set(profitRef, orderProfitRecord({
          orderId: input.orderId, createdAt: profit.createdAt, now, items: merged.items, categoryOf: (id) => categories.get(id) ?? "", pricing,
          couponCode: profit.couponCode, offerId: profit.offerId, online: profit.online,
          settings: { ...profit.settings, productOverrides: { ...costs.productOverrides, ...profit.settings.productOverrides } },
        }));
      }
      return { ok: true as const, pricing, items: merged.items, replay: false };
    });
  } catch (err) {
    if (err instanceof OrderBlocked) return fail(err.status, err.code, err.message);
    throw err;
  }
}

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
import { canAddItems, extraPaise, mergeItems, mergeReservation, mergeStoreLines, repriced, takenByStore, type Pricing } from "./addItems";
import { firestoreRepo, wrapTx } from "./growth/firestoreRepo";
import { planMoney } from "./money";
import { MIN_REFUND_PAISE } from "./refunds";
import { isStaffCancelled, missingStock, neededStock } from "@/lib/vendor/orders";
import { OrderBlocked } from "./orderCore";
import { UNAVAILABLE_NEARBY_MESSAGE, nearbyShortfall, type AvailabilityReader } from "@/lib/catalog/availability";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";

export type AddItemsResult =
  | { ok: true; pricing: Pricing; items: Record<string, unknown>[]; replay: boolean; duePaise?: undefined }
  /** Nothing was changed: an order paid online must first be paid `duePaise` for these items. */
  | { ok: true; pricing: Pricing; items: Record<string, unknown>[]; replay: false; duePaise: number }
  | { ok: false; status: number; code: string; error: string; unavailableProductIds?: string[] };

const KEEP_REQUESTS = 5;
/** Payments for items added to a paid order (./addOnPayment.ts). Server only. */
export const ADD_ON_COLLECTION = "orderAddOns";

/**
 * Adds lines to the customer's own order, in one transaction: the order is read again (it must still be open), the new
 * lines are priced and stocked from fresh product reads, stock is taken, and items, totals and reservation are updated
 * together. `requestId` makes a retry harmless: a request already applied returns the order as it is.
 *
 * After a store accepted the order its own shelf must hold the new items, and gives them in the same transaction.
 * An order paid online is only changed once the extra is paid: without `paid` the amount due is returned and nothing is
 * written. When the new bill is lower (a small item that makes delivery free) the difference goes to GlowVai Money.
 */
export async function addItemsCore(store: Firestore, input: { uid: string; orderId: string; lines: CartLine[]; requestId: string; paid?: { paymentId: string; paise: number; addOnId: string }; now?: number; availability?: AvailabilityReader }): Promise<AddItemsResult> {
  const now = input.now ?? Date.now();
  const fail = (status: number, code: string, error: string): AddItemsResult => ({ ok: false, status, code, error });
  const productIds = [...new Set(input.lines.map((l) => l.productId))];
  const ref = store.collection("orders").doc(input.orderId);
  // One store must be able to fill the order with the new items in it. Only looked at for an order that can still take items
  // and a request not applied yet; every other case is answered by the transaction below, as before.
  const before = (await ref.get()).data() as Record<string, unknown> | undefined;
  const applied = Array.isArray(before?.addItemRequests) && (before.addItemRequests as unknown[]).includes(input.requestId);
  if (before && before.userId === input.uid && !applied && canAddItems(before).ok && !takenByStore(before)) {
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
      if (isStaffCancelled((await tx.get(store.collection("admin_orders").doc(input.orderId))).data())) return fail(409, "TOO_LATE", "This order was cancelled. Place a new order for these items.");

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

      // The accepting store's shelf: every new line must be there, and is taken now.
      const shelf: { ref: FirebaseFirestore.DocumentReference; stock: number }[] = [];
      let storeLines: ReturnType<typeof mergeStoreLines> | null = null;
      if (takenByStore(order)) {
        const need = neededStock({ items: added });
        const inventory = store.collection("vendors").doc(String(order.vendorUid)).collection("vendorInventory");
        const lines = (await tx.getAll(...[...need.keys()].map((key) => inventory.doc(key)))).map((s) => ({ ref: s.ref, productId: s.id, exists: s.exists, stock: Number(s.data()?.stock) || 0, isAvailable: s.data()?.isAvailable === true }));
        const missing = missingStock({ items: added }, lines);
        if (missing.length > 0) return { ok: false as const, status: 409, code: "UNAVAILABLE_NEARBY", error: "This cannot be added to the order now. Place a new order for it.", unavailableProductIds: [...new Set(missing.map((m) => m.productId))] };
        for (const l of lines) shelf.push({ ref: l.ref, stock: l.stock - (need.get(l.productId)?.quantity ?? 0) });
        storeLines = mergeStoreLines((order.stockReservation as { items?: unknown } | undefined)?.items, [...need.values()].map(({ productId, variantId, quantity }) => ({ productId, variantId, quantity })));
      }

      const payment = (order.payment ?? {}) as Record<string, unknown>;
      const due = payment.method === "ONLINE" ? extraPaise(order.pricing as Pricing, pricing) : 0;
      // Less than ₹1 cannot be paid online, so it is not asked for.
      if (!input.paid && due >= MIN_REFUND_PAISE) return { ok: true as const, pricing, items: merged.items, replay: false as const, duePaise: due };
      if (input.paid && input.paid.paise !== due) return fail(409, "PRICE_CHANGED", "The price changed while you were paying.");
      const back = due < 0 ? await planMoney(wrapTx(tx, store), (path) => firestoreRepo(store).ref(path), input.uid, {
        type: "CREDIT", source: "REFUND", paise: -due, key: `money-additems:${input.orderId}:${input.requestId}`, reason: `Lower bill on order ${input.orderId}`, orderId: input.orderId, now,
      }) : null;

      const addedReservation = orderReservationFor(plan);
      const reservation = mergeReservation(order.stockReservation, { platform: addedReservation.platform, variants: addedReservation.variants });

      writeStockChanges(tx, store, plan.decrements, now);
      writeVariantStockChanges(tx, store, plan.variantWrites, now);
      for (const s of shelf) tx.update(s.ref, { stock: s.stock, updatedAt: now });
      if (back?.ok) back.commit();
      if (input.paid) tx.update(store.collection(ADD_ON_COLLECTION).doc(input.paid.addOnId), { status: "APPLIED", paymentId: input.paid.paymentId, updatedAt: now });
      const events = Array.isArray(order.events) ? (order.events as unknown[]) : [];
      tx.update(ref, {
        items: merged.items,
        pricing,
        stockReservation: storeLines ? { ...reservation, items: storeLines } : reservation,
        ...(input.paid ? { "payment.extraPayments": [...(Array.isArray(payment.extraPayments) ? payment.extraPayments : []), { paymentId: input.paid.paymentId, amount: input.paid.paise / 100, at: now }] } : {}),
        addItemRequests: [...done, input.requestId].slice(-KEEP_REQUESTS),
        itemsAddedAt: now,
        events: [...events, { at: now, actor: "Customer", event: `Added ${added.length === 1 ? "an item" : `${added.length} items`} to the order${input.paid ? ` and paid ₹${input.paid.paise / 100} online` : ""}${due < 0 ? `. ₹${-due / 100} went to GlowVai Money` : ""}` }],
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

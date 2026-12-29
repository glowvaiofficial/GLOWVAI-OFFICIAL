import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROFIT_SETTINGS, computeProfit, readProfitSettings, type ProfitSettings } from "../../lib/pricing/profit";
import { orderProfitRecord } from "../../lib/pricing/orderProfit";

const S = DEFAULT_PROFIT_SETTINGS;
const one = (mrp: number, over: { paid?: number; coupon?: number; fees?: number; online?: boolean } = {}, s: ProfitSettings = S) =>
  computeProfit({ lines: [{ productId: "p", quantity: 1, mrp, paid: over.paid ?? mrp }], coupon: over.coupon ?? 0, fees: over.fees ?? 0, online: over.online ?? false }, s);

describe("profit of an order", () => {
  // 75% to the store, ₹50 delivery, ₹10 packing, ₹50 coupon. Exact: -47.5, 2.5 and 52.5; the store's part is rounded to a rupee.
  test("₹250, ₹450 and ₹650 with the ₹50 first-order coupon", () => {
    assert.deepEqual([250, 450, 650].map((m) => one(m, { coupon: 50 }).profit), [-48, 2, 52]);
    assert.deepEqual([250, 450, 650].map((m) => one(m, { coupon: 50 }).vendor), [188, 338, 488]);
  });
  test("30% off plus a coupon is a loss, and the store is still paid on the MRP", () => {
    const r = one(500, { paid: 350, coupon: 50 });
    assert.deepEqual([r.vendor, r.profit, r.marginPercent], [375, -135, -45]);
  });
  test("a bag of several items pays delivery, packing, gift and extras once", () => {
    const s = { ...S, giftCost: 5, extras: [{ name: "Bag", amount: 3 }] };
    const r = computeProfit({ lines: [{ productId: "a", quantity: 2, mrp: 300, paid: 600 }, { productId: "b", quantity: 1, mrp: 400, paid: 400 }], coupon: 0, fees: 0, online: false }, s);
    assert.deepEqual([r.delivery, r.packing, r.gift, r.extras, r.vendor, r.profit], [50, 10, 5, 3, 750, 182]);
  });
  test("the lines always add up to the result", () => {
    const r = one(777, { paid: 699, coupon: 33, fees: 29, online: true }, { ...S, gatewayPercent: 2.36 });
    assert.equal(r.mrp - r.productDiscount - r.coupon - r.coins + r.fees, r.customerPays);
    assert.equal(r.customerPays - r.vendor - r.delivery - r.packing - r.gift - r.gateway - r.extras, r.profit);
    assert.equal(r.gateway, 16);
    assert.equal(one(777, {}, { ...S, gatewayPercent: 2.36 }).gateway, 0); // cash: no gateway fee
  });
  test("product % beats store % beats the default", () => {
    const s = { ...S, vendorOverrides: { v: 70 }, productOverrides: { a: 60 } };
    const v = (productId: string, vendorId: string | null) => computeProfit({ lines: [{ productId, quantity: 1, mrp: 100, paid: 100 }], coupon: 0, fees: 0, online: false, vendorId }, s).vendor;
    assert.deepEqual([v("a", "v"), v("b", "v"), v("b", "x"), v("b", null)], [60, 70, 75, 75]);
  });
  test("damaged settings fall back to the defaults", () => {
    assert.deepEqual(readProfitSettings({ vendorPercent: 400, deliveryCost: "9", extras: [{ name: "", amount: 1 }], vendorOverrides: { a: -1 } }), S);
  });
  test("an order's record keeps the settings of its own day", () => {
    const rec = orderProfitRecord({
      orderId: "GV-1", createdAt: 1, now: 1, categoryOf: () => "Skincare", couponCode: "FIRST", offerId: null, online: false,
      items: [{ productId: "p", productName: "Serum", quantity: 2, unitPrice: 450, listPrice: 500, totalPrice: 900, mrp: 500, discountPercent: 10, discountId: "r1" }],
      pricing: { discountAmount: 50, deliveryFee: 0, coinsRedeemed: 0, tip: 20 }, settings: { ...S, productOverrides: { p: 70, other: 50 } },
    });
    assert.deepEqual(rec.settings.productOverrides, { p: 70 });
    assert.deepEqual([rec.result.mrp, rec.result.productDiscount, rec.result.vendor, rec.result.profit], [1000, 100, 700, 90]); // the rider's tip is not GlowVai's
  });
});

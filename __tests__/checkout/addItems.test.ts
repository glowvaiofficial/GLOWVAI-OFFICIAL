import test from "node:test";
import assert from "node:assert/strict";
import { canAddItems, mergeItems, mergeReservation, repriced } from "../../lib/shop/addItems";

const open = { status: "PLACED", vendorId: null, vendorStatus: "PENDING", payment: { method: "COD" } };
test("an order takes items until it is packed; an online order once it is paid", () => {
  assert.equal(canAddItems(open).ok, true);
  assert.equal(canAddItems({ ...open, payment: { method: "ONLINE", status: "PENDING" } }).ok, false);
  assert.equal(canAddItems({ ...open, payment: { method: "ONLINE", status: "PAID" } }).ok, true);
  assert.equal(canAddItems({ ...open, payment: { method: "UPI_QR", status: "PAID" } }).ok, false);
  const taken = { ...open, status: "VENDOR_ACCEPTED", vendorStatus: "ACCEPTED", vendorId: "VAPP-a", vendorUid: "a" };
  assert.equal(canAddItems(taken).ok, true);
  for (const status of ["PACKED", "READY_FOR_PICKUP", "PICKED_UP", "DELIVERED", "CANCELLED"]) assert.equal(canAddItems({ ...taken, status, vendorStatus: status }).ok, false);
  assert.equal(canAddItems({ ...open, vendorId: "v1" }).ok, false);
  assert.equal(canAddItems({ ...open, subscriptionId: "s" }).ok, false);
  assert.equal(canAddItems(null).ok, false);
});
test("same line adds up, new line is appended, limits hold", () => {
  const a = { productId: "p1", variantId: null, quantity: 2, unitPrice: 100, totalPrice: 200 };
  const m = mergeItems([a], [{ productId: "p1", variantId: null, quantity: 3, unitPrice: 100, totalPrice: 300 }, { productId: "p2", variantId: "v", quantity: 1, unitPrice: 50, totalPrice: 50 }]);
  assert.ok(m.ok);
  if (m.ok) {
    assert.equal(m.items.length, 2);
    assert.equal(m.items[0].quantity, 5);
    assert.equal(m.items[0].totalPrice, 500);
  }
  assert.equal(mergeItems([a], [{ productId: "p1", variantId: null, quantity: 9, unitPrice: 100, totalPrice: 900 }]).ok, false);
  const many = Array.from({ length: 20 }, (_, i) => ({ productId: "p" + i, quantity: 1, unitPrice: 1, totalPrice: 1 }));
  assert.equal(mergeItems(many, [{ productId: "zz", quantity: 1, unitPrice: 1, totalPrice: 1 }]).ok, false);
});
test("reservation merges per product and per variant, keeps releasedAt null", () => {
  const r = mergeReservation({ platform: [{ productId: "p1", quantity: 2 }], variants: [{ productId: "p2", variantId: "v", quantity: 1 }], releasedAt: null }, { platform: [{ productId: "p1", quantity: 3 }, { productId: "p3", quantity: 1 }], variants: [{ productId: "p2", variantId: "v", quantity: 2 }] });
  assert.deepEqual(r.platform, [{ productId: "p1", quantity: 5 }, { productId: "p3", quantity: 1 }]);
  assert.deepEqual(r.variants, [{ productId: "p2", variantId: "v", quantity: 3 }]);
  assert.equal(r.releasedAt, null);
  assert.deepEqual(mergeReservation(undefined, { platform: [], variants: [] }).platform, []);
});
test("pricing: coupon, coins, tip, fees stay; delivery fee is recomputed", () => {
  const p = { subtotal: 400, itemTotal: 400, deliveryFee: 40, discountAmount: 50, tip: 10, coinsRedeemed: 20, packagingFee: 5, handlingFee: 3, grandTotal: 400 - 50 + 40 + 10 - 20 + 5 + 3 };
  const q = repriced(p, 200, (t) => (t >= 500 ? 0 : 40));
  assert.equal(q.subtotal, 600);
  assert.equal(q.itemTotal, 600);
  assert.equal(q.deliveryFee, 0);
  assert.equal(q.grandTotal, 600 - 50 + 0 + 10 - 20 + 5 + 3);
  assert.equal(q.discountAmount, 50);
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { OFFER_CLOSE_MS, OFFER_WINDOW_MS, offerBlock } from "../../lib/vendor/orders";
import type { OperatingVendor } from "../../lib/vendor/state";
import { NO_STORE_AFTER_MS, liveTrackingView } from "../../lib/shop/tracking";

const NOW = 1_762_400_000_000;
const vendor: OperatingVendor = { uid: "v1", applicationId: "VAPP-v1", storeName: "Glow", canOperate: true, approved: true, isOnline: true, lastSeenAt: NOW - 10_000, servicePincodes: ["530017"] };
const order = (age: number, extra: Record<string, unknown> = {}) => ({ status: "PLACED", vendorId: null, shippingAddress: { pincode: "530017" }, createdAt: NOW - age, ...extra });
const view = (o: Record<string, unknown>) => liveTrackingView({ order: o, overlay: null, orderId: "GV-1", now: NOW, rider: null, riderFirstName: null, store: null, storePhone: null });

describe("an order nobody accepts stops being offered, and the customer is told", () => {
  test("offered inside the window, closed after it, and the two windows agree", () => {
    assert.equal(offerBlock(order(60_000), vendor, NOW), null);
    assert.equal(offerBlock(order(OFFER_WINDOW_MS + 60_000), vendor, NOW), null, "still open during the two minutes of grace");
    assert.equal(offerBlock(order(OFFER_CLOSE_MS + 1000), vendor, NOW), "EXPIRED");
    assert.equal(offerBlock(order(23 * 3600_000), vendor, NOW), "EXPIRED");
    assert.equal(NO_STORE_AFTER_MS, OFFER_CLOSE_MS);
  });
  test("accepting an old order is refused even when the app skips the freshness check", () => {
    assert.equal(offerBlock(order(23 * 3600_000), vendor, NOW, { ignoreFreshness: true }), "EXPIRED");
  });
  test("staff can still send an old order to one store on purpose", () => {
    const targeted = order(23 * 3600_000, { dispatch: { targetVendorUid: "v1", targetUntil: NOW + 60_000 } });
    assert.equal(offerBlock(targeted, vendor, NOW), null);
    assert.equal(offerBlock(targeted, { ...vendor, uid: "v2" }, NOW), "EXPIRED", "other stores do not get an old order that staff sent elsewhere");
  });
  test("orders already accepted are not affected", () => {
    assert.equal(offerBlock(order(23 * 3600_000, { vendorId: "VAPP-v1", vendorUid: "v1" }), vendor, NOW), "ASSIGNED");
  });
  test("the customer sees 'No store has accepted yet' only for a PLACED order with no store after the wait", () => {
    assert.equal(view(order(60_000)).phase, "confirming");
    const stale = view(order(NO_STORE_AFTER_MS + 1000));
    assert.equal(stale.phase, "no_store");
    assert.equal(stale.title, "No store has accepted yet");
    assert.match(stale.subtitle, /cancel it/);
    assert.notEqual(view(order(NO_STORE_AFTER_MS + 1000, { vendorId: "VAPP-v1", status: "VENDOR_ACCEPTED" })).phase, "no_store");
    assert.notEqual(view(order(NO_STORE_AFTER_MS + 1000, { status: "CANCELLED" })).phase, "no_store");
  });
});

import { splitByStock } from "../../lib/vendor/stockSplit";

describe("a store is told which waiting orders it cannot fill", () => {
  const orderOf = (productId: string, quantity: number, title: string) => ({ items: [{ productId, quantity, title, unitPrice: 100, totalPrice: 100 * quantity }] });
  const shelf = async () => [
    { productId: "have-it", exists: true, stock: 5, isAvailable: true },
    { productId: "low", exists: true, stock: 1, isAvailable: true },
    { productId: "off", exists: true, stock: 9, isAvailable: false },
  ];
  test("fillable orders pass, the others come back with what is missing and no customer data", async () => {
    const rows = [
      { order: orderOf("have-it", 2, "Serum"), item: "A" },
      { order: orderOf("low", 3, "Cream"), item: "B" },
      { order: orderOf("never-stocked", 1, "Toner"), item: "C" },
      { order: orderOf("off", 1, "Mist"), item: "D" },
    ];
    const out = await splitByStock("v1", rows, shelf);
    assert.deepEqual(out.fillable, ["A"]);
    assert.deepEqual(out.blocked.map((b) => b.item), ["B", "C", "D"]);
    assert.deepEqual(out.blocked[0].missing, [{ title: "Cream", need: 3, have: 1 }]);
    assert.deepEqual(out.blocked[1].missing, [{ title: "Toner", need: 1, have: 0 }]);
    assert.deepEqual(out.blocked[2].missing, [{ title: "Mist", need: 1, have: 0 }]);
    assert.equal(JSON.stringify(out.blocked).includes("unitPrice"), false);
  });
  test("when the shelf cannot be read nothing is hidden and nothing is reported", async () => {
    const out = await splitByStock("v1", [{ order: orderOf("x", 1, "X"), item: "A" }], async () => { throw new Error("down"); });
    assert.deepEqual(out, { fillable: ["A"], blocked: [] });
  });
});

import { cleanVendorRouting, offerCloseOf, offerWindowOf } from "../../lib/vendor/offerWindow";
import { isExpiredUnaccepted } from "../../lib/shop/expireRules";

test("offer window: 5 minutes by default, 3 to 5 allowed, per order", () => {
  assert.equal(offerWindowOf({}), 5 * 60_000);
  assert.equal(offerWindowOf({ offerWindowMs: 3 * 60_000 }), 3 * 60_000);
  assert.equal(offerWindowOf({ offerWindowMs: 10 * 60_000 }), 5 * 60_000, "out of range falls back to the default");
  assert.equal(offerCloseOf({ offerWindowMs: 3 * 60_000 }), 4 * 60_000);
  assert.deepEqual(cleanVendorRouting({ responseSeconds: 60 }), { responseSeconds: 180, rankingEnabled: false, maxActiveOrders: 0 });
  assert.deepEqual(cleanVendorRouting({ responseSeconds: 900 }), { responseSeconds: 300, rankingEnabled: false, maxActiveOrders: 0 });
  assert.deepEqual(cleanVendorRouting(null), { responseSeconds: 300, rankingEnabled: false, maxActiveOrders: 0 });
});

test("only an unaccepted cash-on-delivery order past its window is closed by the system", () => {
  const base = { status: "PLACED", payment: { method: "COD" }, createdAt: NOW - 10 * 60_000 };
  assert.equal(isExpiredUnaccepted(base, NOW), true);
  assert.equal(isExpiredUnaccepted({ ...base, createdAt: NOW - 2 * 60_000 }, NOW), false);
  assert.equal(isExpiredUnaccepted({ ...base, vendorId: "VAPP-x" }, NOW), false);
  assert.equal(isExpiredUnaccepted({ ...base, payment: { method: "ONLINE" } }, NOW), false);
  assert.equal(isExpiredUnaccepted({ ...base, status: "VENDOR_ACCEPTED" }, NOW), false);
  assert.equal(isExpiredUnaccepted({ ...base, subscriptionId: "s1" }, NOW), false);
});

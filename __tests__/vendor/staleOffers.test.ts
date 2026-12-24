import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { OFFER_CLOSE_MS, OFFER_WINDOW_MS, offerBlock, toVendorOrder } from "../../lib/vendor/orders";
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
    assert.equal(offerBlock(order(23 * 3600_000), vendor, NOW), "EXPIRED");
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

import { cleanVendorRouting, offerCloseOf, offerStartOf, offerWindowOf } from "../../lib/vendor/offerWindow";
import { isExpiredUnaccepted } from "../../lib/shop/expireRules";
import { orderStillRinging } from "../../lib/vendor/offerRing";
import { readFileSync } from "node:fs";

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

test("a cash-on-delivery order staff sent to one store stays open until that offer runs out", () => {
  const base = { status: "PLACED", payment: { method: "COD" }, createdAt: NOW - 60 * 60_000 };
  assert.equal(isExpiredUnaccepted({ ...base, dispatch: { targetVendorUid: "v1", targetUntil: NOW + 1 } }, NOW), false);
  assert.equal(isExpiredUnaccepted({ ...base, dispatch: { targetVendorUid: "v1", targetUntil: NOW } }, NOW), true);
  assert.equal(isExpiredUnaccepted({ ...base, dispatch: { targetVendorUid: null, targetUntil: NOW + 60_000 } }, NOW), true);
});

describe("the offer clock starts when the order is offered, not when checkout began", () => {
  test("offerStartOf: offerStartedAt when it is a real time, else createdAt, else 0", () => {
    assert.equal(offerStartOf({ createdAt: 5, offerStartedAt: 9 }), 9);
    for (const bad of [undefined, null, 0, -1, NaN, Infinity, "9"]) assert.equal(offerStartOf({ createdAt: 5, offerStartedAt: bad }), 5);
    assert.equal(offerStartOf({}), 0);
    assert.equal(offerStartOf({ createdAt: "x" }), 0);
    assert.equal(offerStartOf(undefined), 0);
  });
  test("an order paid long after checkout began gets its full window, then closes", () => {
    const paid = order(20 * 60_000, { offerStartedAt: NOW - 60_000, payment: { method: "ONLINE", status: "PAID" } });
    assert.equal(offerBlock(paid, vendor, NOW), null);
    assert.equal(orderStillRinging(paid, NOW), true);
    assert.equal(view(paid).phase, "confirming");
    const shown = toVendorOrder(paid, { uid: "v1", isOffer: true });
    assert.equal(shown.offerExpiresAt, NOW - 60_000 + OFFER_WINDOW_MS);
    assert.equal(shown.placedAt, NOW - 20 * 60_000, "the placed time is unchanged");
    const late = { ...paid, offerStartedAt: NOW - OFFER_CLOSE_MS - 1000 };
    assert.equal(offerBlock(late, vendor, NOW), "EXPIRED");
    assert.equal(orderStillRinging(late, NOW), false);
    assert.equal(view(late).phase, "no_store");
  });
});

test("the customer is not told the search ended while staff have the order on offer to one store", () => {
  const old = order(60 * 60_000, { dispatch: { targetVendorUid: "v1", targetUntil: NOW + 1 } });
  assert.equal(view(old).phase, "confirming");
  assert.equal(view({ ...old, dispatch: { targetVendorUid: "v1", targetUntil: NOW } }).phase, "no_store");
});

// Firestore runs the callback again when verify and the webhook meet. A result left from the first run would ring the stores twice.
test("payment routes clear their result at the start of every transaction run", () => {
  const flags = { verify: ["confirmed = false;", "lateRefund = false;"], webhook: ["notice = null;", "offerPool = null;", "lateRefund = false;"] };
  for (const [name, resets] of Object.entries(flags)) {
    const src = readFileSync(`app/api/shop/payments/razorpay/${name}/route.ts`, "utf8");
    const start = src.slice(src.indexOf("runTransaction(async (tx) =>"));
    const beforeChecks = start.slice(0, start.indexOf("isClosedUnpaid("));
    for (const reset of resets) assert.ok(beforeChecks.includes(reset), `${name}: ${reset}`);
  }
});

test("an order a store gives back is offered to the other stores for a full new window, and they are rung", () => {
  const accepted = order(20 * 60_000, { payment: { method: "COD" }, dispatch: { declinedBy: ["v1"] } });
  assert.equal(offerBlock(accepted, { ...vendor, uid: "v2" }, NOW), "EXPIRED", "without a new clock nobody could take it");
  const returned = { ...accepted, offerStartedAt: NOW };
  assert.equal(offerBlock(returned, { ...vendor, uid: "v2" }, NOW), null);
  assert.equal(offerBlock(returned, vendor, NOW), "DECLINED");
  assert.equal(isExpiredUnaccepted(returned, NOW + 60_000), false);
  const route = readFileSync(new URL("../../app/api/vendor/orders/[orderId]/cancel/route.ts", import.meta.url), "utf8");
  assert.match(route, /status: "PLACED",[^}]*offerStartedAt: heldUntil\(order, now\) \?\? now/);
  assert.match(route, /deferAfterResponse\(async \(\) => \{\s*await forgetRings\(store, orderId\);\s*if \(given\.riderId\) await notifyRiderCancelled\(given\.riderId, orderId\);\s*await notifyOfferPool\(store, orderId, given\.pincode\);/);
});

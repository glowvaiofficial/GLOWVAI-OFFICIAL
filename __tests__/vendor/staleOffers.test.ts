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

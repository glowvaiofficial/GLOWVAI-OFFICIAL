import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { etaMinutes, isRiderStale, liveTrackingView, PHASE_COPY, phaseCopy, roundCoord5, trackingPhase, vendorLocation, type TrackingPhase } from "../../lib/shop/tracking";
import { clearOrdersCacheForTests, invalidateOrdersCache, ordersCacheKey, readOrdersCache, writeOrdersCache } from "../../lib/shop/ordersCache";

const NOW = Date.UTC(2026, 11, 4, 12, 0);
const HOME = { lat: 16.5, lng: 80.6 };
const km = (d: number) => ({ lat: HOME.lat + d / 111.195, lng: HOME.lng });

describe("eta", () => {
  test("distance / 20 km/h plus 2 minutes, whole minutes", () => {
    assert.equal(etaMinutes(km(5), HOME, NOW, NOW), 17); // 15 + 2
    assert.equal(etaMinutes(km(1), HOME, NOW, NOW), 5); // 3 + 2
  });
  test("clamped to 2..90", () => {
    assert.equal(etaMinutes(km(0), HOME, NOW, NOW), 2);
    assert.equal(etaMinutes(km(100), HOME, NOW, NOW), 90);
  });
  test("null when the point is stale or a side is missing", () => {
    assert.equal(etaMinutes(km(2), HOME, NOW - 120_000, NOW), null);
    assert.equal(etaMinutes(null, HOME, NOW, NOW), null);
    assert.equal(etaMinutes(km(2), null, NOW, NOW), null);
  });
  test("freshness rule", () => {
    assert.equal(isRiderStale(NOW - 119_999, NOW), false);
    assert.equal(isRiderStale(NOW - 120_000, NOW), true);
    assert.equal(isRiderStale(null, NOW), true);
  });
});

describe("rounding and store location", () => {
  test("5 decimals", () => {
    assert.equal(roundCoord5(16.5000049), 16.5);
    assert.equal(roundCoord5(80.612345678), 80.61235);
  });
  test("vendor application coordinates or storeLocation", () => {
    assert.deepEqual(vendorLocation({ coordinates: { latitude: 16.5, longitude: 80.6 } }), { lat: 16.5, lng: 80.6 });
    assert.deepEqual(vendorLocation({ storeLocation: { lat: 1, lng: 2 } }), { lat: 1, lng: 2 });
    assert.equal(vendorLocation({ coordinates: { latitude: "x", longitude: 2 } }), null);
    assert.equal(vendorLocation({}), null);
  });
});

describe("stage to copy", () => {
  test("every phase has plain copy and no raw placeholder except the rider name", () => {
    for (const p of Object.keys(PHASE_COPY) as TrackingPhase[]) {
      const c = phaseCopy(p, "Aarav");
      assert.ok(c.title && c.body);
      assert.ok(!/[{}]/.test(c.title + c.body));
    }
  });
  test("phase by stage and assignment", () => {
    assert.equal(trackingPhase(4, false, "PACKED", false, false), "finding_rider");
    assert.equal(trackingPhase(4, false, "PACKED", true, false), "rider_assigned");
    assert.equal(trackingPhase(4, false, "PACKED", true, true), "rider_at_store");
    assert.equal(trackingPhase(5, false, "OUT_FOR_DELIVERY", true, false), "out_for_delivery");
    assert.equal(trackingPhase(null, true, "CANCELLED", false, false), "cancelled");
  });
  test("view carries eta, stale flag and masked contact only while open and assigned", () => {
    const order = { status: "OUT_FOR_DELIVERY", userId: "u", deliveryPartnerId: "p1", customerLocation: HOME };
    const v = liveTrackingView({ order, overlay: null, orderId: "GV-1", now: NOW, rider: { ...km(4.5), updatedAt: NOW - 10_000 }, riderFirstName: "Aarav", store: null, storePhone: null, riderPhone: "9876543210" });
    assert.equal(v.etaMinutes, 16);
    assert.equal(v.map.riderStale, false);
    assert.equal(v.riderContact?.display, "+91 •••••• 3210");
    const stale = liveTrackingView({ order, overlay: null, orderId: "GV-1", now: NOW, rider: { ...km(4.5), updatedAt: NOW - 300_000 }, riderFirstName: null, store: null, storePhone: null });
    assert.equal(stale.etaMinutes, null);
    assert.equal(stale.map.riderStale, true);
    const done = liveTrackingView({ order: { ...order, status: "DELIVERED" }, overlay: null, orderId: "GV-1", now: NOW, rider: null, riderFirstName: null, store: null, storePhone: null, riderPhone: "9876543210" });
    assert.equal(done.riderContact, null);
  });
});

describe("orders list cache", () => {
  test("hit within 5 s, expires after, invalidated per customer", () => {
    clearOrdersCacheForTests();
    const k = ordersCacheKey("u1", "all", 20, null);
    writeOrdersCache(k, "u1", { ok: true }, 1000);
    assert.deepEqual(readOrdersCache(k, 5999), { ok: true });
    assert.equal(readOrdersCache(k, 6000), null);
    writeOrdersCache(k, "u1", { ok: true }, 1000);
    writeOrdersCache(ordersCacheKey("u2", "all", 20, null), "u2", { ok: 2 }, 1000);
    invalidateOrdersCache("u1");
    assert.equal(readOrdersCache(k, 1001), null);
    assert.deepEqual(readOrdersCache(ordersCacheKey("u2", "all", 20, null), 1001), { ok: 2 });
  });
});

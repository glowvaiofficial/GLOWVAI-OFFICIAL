// A store that is switched on is open to customers in its area, whether or not its app is open. Switched off: unavailable.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeAvailability, storeCanServe, type AvailabilityReader } from "../../lib/catalog/availability";
import type { OperatingVendor } from "../../lib/vendor/state";

const PIN = "530001";
const DAY = 24 * 60 * 60_000;
const NIGHT = Date.parse("2026-12-24T03:00:00+05:30");
const store = (over: Partial<OperatingVendor> = {}): OperatingVendor => ({
  uid: "a", applicationId: "VAPP-a", storeName: "A", canOperate: true, approved: true, isOnline: true,
  lastSeenAt: NIGHT - 3 * DAY, servicePincodes: [PIN], areaPincodes: null, ...over,
});

test("switched on: available however long ago the app was open, at any hour", () => {
  for (const lastSeenAt of [NIGHT, NIGHT - 3 * DAY, null]) assert.equal(storeCanServe(store({ lastSeenAt }), PIN, NIGHT), true);
});

const NOON = Date.UTC(2026, 11, 23, 6, 30); // 12 noon in India
test("switched off: not available in the day; at night the order is for the morning, so the switch does not matter", () => {
  assert.equal(storeCanServe(store({ isOnline: false }), PIN, NOON), false);
  assert.equal(storeCanServe(store({ isOnline: false }), PIN, NIGHT), true);
});

test("not approved or another area: not available", () => {
  for (const over of [{ canOperate: false }, { servicePincodes: ["500001"] }, { areaPincodes: ["500001"] }] as Partial<OperatingVendor>[]) {
    assert.equal(storeCanServe(store(over), PIN, NIGHT), false, JSON.stringify(over));
  }
});

test("the product answer follows the switch and the area", async () => {
  const reader = (v: OperatingVendor): AvailabilityReader => ({
    storesServing: async (pin) => (v.servicePincodes.includes(pin) ? [v] : []),
    optionIds: async () => new Map(),
    stockLines: async () => new Map([["p1", { exists: true, stock: 5, isAvailable: true }]]),
  });
  const ask = async (v: OperatingVendor, pincode = PIN, at = NIGHT) => (await computeAvailability(reader(v), { pincode, productIds: ["p1"], variantIds: {} }, at)).items.p1;
  assert.deepEqual(await ask(store()), { available: true });
  assert.deepEqual(await ask(store({ isOnline: false }), PIN, NOON), { available: false, reason: "NO_STORE_NEARBY" });
  assert.deepEqual(await ask(store(), "500001"), { available: false, reason: "NO_STORE_NEARBY" });
});

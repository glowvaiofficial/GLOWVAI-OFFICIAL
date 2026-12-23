// An open store stays available to customers for 30 minutes after its app was last on screen, inside its opening hours.
import { test } from "node:test";
import assert from "node:assert/strict";
import { STORE_VISIBLE_MS, storeCanServe } from "../../lib/catalog/availability";
import { operatingVendor, withinHours, type OperatingVendor } from "../../lib/vendor/state";

const PIN = "500001";
const ist = (hhmm: string) => Date.parse(`2026-12-23T${hhmm}:00+05:30`);
const NOON = ist("12:00");
const hours = { openTime: "09:00", closeTime: "21:00", isOpenToday: true };
const store = (over: Partial<OperatingVendor> = {}): OperatingVendor => ({
  uid: "a", applicationId: "VAPP-a", storeName: "A", canOperate: true, approved: true, isOnline: true,
  lastSeenAt: NOON - 10 * 60_000, servicePincodes: [PIN], areaPincodes: null, hours, ...over,
});

test("seen 10 minutes ago, open, inside hours: available", () => assert.equal(storeCanServe(store(), PIN, NOON), true));

test("the 30-minute edge", () => {
  assert.equal(storeCanServe(store({ lastSeenAt: NOON - STORE_VISIBLE_MS }), PIN, NOON), true);
  assert.equal(storeCanServe(store({ lastSeenAt: NOON - STORE_VISIBLE_MS - 1 }), PIN, NOON), false);
});

test("every other reason still hides the store", () => {
  for (const over of [{ isOnline: false }, { canOperate: false }, { servicePincodes: ["560001"] }, { areaPincodes: ["560001"] }, { lastSeenAt: null }, { hours: null }, { hours: undefined }, { hours: { ...hours, isOpenToday: false } }] as Partial<OperatingVendor>[]) {
    assert.equal(storeCanServe(store(over), PIN, NOON), false, JSON.stringify(over));
  }
});

test("outside opening hours the 3-minute rule stays", () => {
  const night = ist("22:00");
  assert.equal(storeCanServe(store({ lastSeenAt: night - 10 * 60_000 }), PIN, night), false);
  assert.equal(storeCanServe(store({ lastSeenAt: night - 60_000 }), PIN, night), true);
});

test("hours: edges, past midnight, none", () => {
  assert.equal(withinHours(hours, ist("09:00")), true);
  assert.equal(withinHours(hours, ist("08:59")), false);
  assert.equal(withinHours(hours, ist("21:00")), false);
  const late = { openTime: "18:00", closeTime: "02:00", isOpenToday: true };
  assert.equal(withinHours(late, ist("01:30")), true);
  assert.equal(withinHours(late, ist("03:00")), false);
  assert.equal(withinHours(null, NOON), false);
});

test("hours come from the application, staff-edited ones first", () => {
  const app = { operatingHours: { openTime: "10:00", closeTime: "20:00", isOpenToday: true } };
  assert.deepEqual(operatingVendor("a", app, null).hours, { openTime: "10:00", closeTime: "20:00", isOpenToday: true });
  assert.equal(operatingVendor("a", app, { hours: "11:00 to 19:00" }).hours?.openTime, "11:00");
  assert.equal(operatingVendor("a", {}, null).hours, null);
});

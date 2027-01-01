// Stores that pay to be asked first, and what a store may change about itself.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { offerBlock, PRIORITY_MS } from "../../lib/vendor/orders";
import { operatingVendor, toVendorMe, type OperatingVendor } from "../../lib/vendor/state";
import { parseProfilePatch } from "../../lib/vendor/profile-edit";
import { profileActivity } from "../../lib/vendor/activityRules";

const NOW = 1_800_000_000_000;
const NOON = Date.UTC(2026, 10, 6, 6, 30);
const vendor = (uid: string) => ({ uid, canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null }) as unknown as OperatingVendor;
const order = (dispatch: Record<string, unknown>) => ({ status: "PLACED", vendorId: null, createdAt: NOON, shippingAddress: { pincode: "500001" }, dispatch });

describe("get orders first", () => {
  test("the other stores see the order after a minute, the paying one at once", () => {
    const o = order({ firstFor: ["a"], firstUntil: NOON + PRIORITY_MS });
    assert.equal(offerBlock(o, vendor("a"), NOON + 1000), null);
    assert.equal(offerBlock(o, vendor("b"), NOON + 1000), "PRIORITY");
    assert.equal(offerBlock(o, vendor("b"), NOON + PRIORITY_MS), null);
  });
  test("staff can still send it to another store, and an odd record hides it from nobody", () => {
    const sent = order({ firstFor: ["a"], firstUntil: NOON + PRIORITY_MS, targetVendorUid: "b", targetUntil: NOON + PRIORITY_MS });
    assert.equal(offerBlock(sent, vendor("b"), NOON + 1000), null);
    for (const d of [{}, { firstFor: [], firstUntil: NOON + PRIORITY_MS }, { firstFor: "a", firstUntil: NOON + PRIORITY_MS }]) assert.equal(offerBlock(order(d), vendor("b"), NOON + 1000), null);
  });
  test("the plan is read from the staff record only", () => {
    assert.equal(operatingVendor("a", { priorityUntil: NOW }, { priorityUntil: NOW + 1 }).priorityUntil, NOW + 1);
    assert.equal(operatingVendor("a", { priorityUntil: NOW }, null).priorityUntil, null);
    assert.equal(toVendorMe("a", {}, { priorityUntil: NOW }).priorityUntil, NOW);
    assert.equal("priorityUntil" in toVendorMe("a", {}, null), false);
  });
});

describe("the store's own name and photo", () => {
  const photo = "https://glowvai.in/api/shop/catalog-image/0123456789abcdef01234567";
  test("a clean name and a photo uploaded to GlowVai are kept; null clears them", () => {
    assert.deepEqual(parseProfilePatch({ displayName: "  Sri   Medicals, Benz Circle ", photoUrl: photo }, ""), { ok: true, value: { displayName: "Sri Medicals, Benz Circle", photoUrl: photo } });
    assert.deepEqual(parseProfilePatch({ displayName: null, photoUrl: null }, ""), { ok: true, value: { displayName: null, photoUrl: null } });
  });
  test("bad values are refused", () => {
    for (const b of [{ displayName: "a" }, { displayName: "x".repeat(61) }, { displayName: "<b>Shop" }, { displayName: 5 }, { photoUrl: "https://example.com/a.jpg" }, { photoUrl: 5 }, { photoUrl: `${photo}?x=1` }, { storeName: "New" }, {}]) assert.equal(parseProfilePatch(b, "").ok, false, JSON.stringify(b));
  });
  test("the admin timeline names the change, and the registered name stays", () => {
    assert.deepEqual(profileActivity({ displayName: "Old" }, { displayName: "New" }), [{ kind: "NAME", from: "Old", to: "New" }]);
    const view = toVendorMe("a", { storeName: "Registered", displayName: "Mine" }, null).application;
    assert.equal(view?.storeName, "Registered");
    assert.equal(view?.displayName, "Mine");
  });
});

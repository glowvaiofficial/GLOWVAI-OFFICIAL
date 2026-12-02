// A suspended store keeps `approved` (it may still read its own orders) but may not change its stock or ask for products.
// A paused store still manages its stock (it finishes what it accepted and restocks).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mayManageStore, operatingVendor } from "../../lib/vendor/state";

const app = { storeName: "Glow Store", servicePincodes: ["560001"], isOnline: false, lastSeenAt: null, status: "PENDING_APPROVAL" };
const overlay = (operationalStatus: string) => ({ applicationStatus: "APPROVED", operationalStatus });

describe("mayManageStore", () => {
  test("active store may manage its stock", () => {
    const v = operatingVendor("u1", app, overlay("ACTIVE"));
    assert.equal(v.suspended, false);
    assert.equal(mayManageStore(v), true);
  });

  test("paused store may still manage its stock", () => {
    const v = operatingVendor("u1", app, overlay("PAUSED"));
    assert.equal(v.approved, true);
    assert.equal(v.canOperate, false);
    assert.equal(mayManageStore(v), true);
  });

  test("suspended store is approved but may not manage stock or request products", () => {
    const v = operatingVendor("u1", app, overlay("SUSPENDED"));
    assert.equal(v.approved, true);
    assert.equal(v.suspended, true);
    assert.equal(v.canOperate, false);
    assert.equal(mayManageStore(v), false);
  });

  test("unapproved store may not manage stock", () => {
    assert.equal(mayManageStore(operatingVendor("u1", app, { applicationStatus: "UNDER_REVIEW" })), false);
    assert.equal(mayManageStore(operatingVendor("u1", null, null)), false);
  });
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { checkPickupCode, codeIssuedForThisStore, codeMatches, hashPickupCode, pickupCodeFields } from "../../lib/vendor/pickup";

// A READY order holding a version 2 code issued by store s1, plus the same order after it moved to store s2.
const issued = (orderId: string, code: string, vendorUid: string) => ({ ...pickupCodeFields(orderId, code, vendorUid, 1000) });
const orderWith = (orderId: string, code: string, vendorUid: string, holder = vendorUid) => ({
  status: "READY_FOR_PICKUP",
  vendorUid: holder,
  pickup: { codeHash: issued(orderId, code, vendorUid)["pickup.codeHash"], codeVersion: 2, vendorUid, attempts: 0 },
});

describe("a pickup code belongs to one order and one store", () => {
  test("the code opens its own order for its own store", () => {
    const o = orderWith("GV-1", "123456", "s1");
    assert.equal(codeMatches(o, "GV-1", "123456"), true);
    assert.equal(checkPickupCode(o, "GV-1", "123456").kind, "ok");
  });
  test("the same digits never open a different order", () => {
    const o = orderWith("GV-1", "123456", "s1");
    assert.equal(codeMatches(o, "GV-2", "123456"), false);
  });
  test("a code made for store s1 is worthless once the order belongs to store s2", () => {
    const moved = orderWith("GV-1", "123456", "s1", "s2");
    assert.equal(codeIssuedForThisStore(moved), false);
    assert.equal(codeMatches(moved, "GV-1", "123456"), false);
    assert.equal(checkPickupCode(moved, "GV-1", "123456").kind, "wrong");
  });
  test("the hash itself differs per store, so a hash from one store cannot be replayed for another", () => {
    assert.notEqual(hashPickupCode("GV-1", "123456", "s1"), hashPickupCode("GV-1", "123456", "s2"));
    assert.notEqual(hashPickupCode("GV-1", "123456", "s1"), hashPickupCode("GV-1", "123456"));
  });
  test("an older order-only code still works for orders made ready before version 2", () => {
    const legacy = { status: "READY_FOR_PICKUP", vendorUid: "s1", pickup: { codeHash: hashPickupCode("GV-9", "654321"), attempts: 0 } };
    assert.equal(codeIssuedForThisStore(legacy), true);
    assert.equal(codeMatches(legacy, "GV-9", "654321"), true);
    assert.equal(codeMatches(legacy, "GV-9", "000000"), false);
  });
  test("no code, or no store on a version 2 order, counts as not issued", () => {
    assert.equal(codeIssuedForThisStore({ status: "READY_FOR_PICKUP", vendorUid: "s1" }), false);
    assert.equal(codeIssuedForThisStore({ vendorUid: "", pickup: { codeHash: "ab", codeVersion: 2, vendorUid: "" } }), false);
  });
});

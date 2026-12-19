import test from "node:test";
import assert from "node:assert/strict";
import { splitByCapacity, ACTIVE_ORDER_STATUSES } from "../../lib/vendor/capacity";
import { cleanVendorRouting, DEFAULT_VENDOR_ROUTING } from "../../lib/vendor/offerWindow";

const uids = ["a", "b", "c"];
test("limit off (0 or missing): nobody skipped, whatever the counts", () => {
  const r = splitByCapacity(uids, { a: 99, b: 99, c: 99 }, 0);
  assert.deepEqual(r, { eligible: uids, skipped: [], allFull: false });
  assert.equal(splitByCapacity(uids, {}, NaN).skipped.length, 0);
});
test("at the limit is skipped, under the limit stays", () => {
  const r = splitByCapacity(uids, { a: 3, b: 2, c: 5 }, 3);
  assert.deepEqual(r.eligible, ["b"]);
  assert.deepEqual(r.skipped, [{ uid: "a", reason: "AT_CAPACITY", active: 3 }, { uid: "c", reason: "AT_CAPACITY", active: 5 }]);
  assert.equal(r.allFull, false);
});
test("a store with no count reads as empty", () => {
  assert.deepEqual(splitByCapacity(uids, { a: 3 }, 3).eligible, ["b", "c"]);
});
test("all stores full falls back to everyone so no order is stranded", () => {
  const r = splitByCapacity(uids, { a: 4, b: 4, c: 4 }, 3);
  assert.deepEqual(r.eligible, uids);
  assert.equal(r.skipped.length, 0);
  assert.equal(r.allFull, true);
});
test("empty candidate list is not 'all full'", () => {
  assert.equal(splitByCapacity([], {}, 3).allFull, false);
});
test("the setting defaults to 0 and is cleaned", () => {
  assert.equal(DEFAULT_VENDOR_ROUTING.maxActiveOrders, 0);
  assert.equal(cleanVendorRouting(null).maxActiveOrders, 0);
  assert.equal(cleanVendorRouting({ responseSeconds: 240 }).maxActiveOrders, 0);
  assert.equal(cleanVendorRouting({ maxActiveOrders: -4 }).maxActiveOrders, 0);
  assert.equal(cleanVendorRouting({ maxActiveOrders: "x" }).maxActiveOrders, 0);
  assert.equal(cleanVendorRouting({ maxActiveOrders: 6.7 }).maxActiveOrders, 6);
  assert.equal(cleanVendorRouting({ maxActiveOrders: 9999 }).maxActiveOrders, 500);
  assert.equal(cleanVendorRouting({ responseSeconds: 240, maxActiveOrders: 3 }).responseSeconds, 240);
});
test("active states cover placed, accepted and packed", () => {
  for (const s of ["PLACED", "VENDOR_ACCEPTED", "PACKED"]) assert.ok((ACTIVE_ORDER_STATUSES as readonly string[]).includes(s));
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER_RULES, NO_ORDER_RULES, MAX_FEE, MAX_MIN_ORDER, belowMinimumMessage, cleanOrderRules, clientShowsFees, feesFor, shortOfMinimum } from "../../lib/shop/orderRules";

const headers = (v: string | null) => ({ get: (n: string) => (n === "x-glowvai-fees" ? v : null) });

describe("owner order rules", () => {
  test("nothing is saved: the minimum is 199 and there are no fees", () => {
    assert.deepEqual(cleanOrderRules(null), DEFAULT_ORDER_RULES);
    assert.deepEqual(cleanOrderRules({}), DEFAULT_ORDER_RULES);
    assert.deepEqual(feesFor(DEFAULT_ORDER_RULES, true), { packaging: 0, handling: 0 });
    assert.equal(shortOfMinimum(DEFAULT_ORDER_RULES, 150), 49);
    assert.equal(cleanOrderRules({ minOrderValue: 0 }).minOrderValue, 0, "the owner can switch it off");
  });
  test("values are whole rupees, never negative, and capped", () => {
    assert.deepEqual(cleanOrderRules({ minOrderValue: "199.6", packagingFee: 12.4, handlingFee: "5" }), { minOrderValue: 200, packagingFee: 12, handlingFee: 5 });
    assert.deepEqual(cleanOrderRules({ minOrderValue: -5, packagingFee: "abc", handlingFee: null }), NO_ORDER_RULES);
    assert.deepEqual(cleanOrderRules({ minOrderValue: 9e9, packagingFee: 9e9, handlingFee: 9e9 }), { minOrderValue: MAX_MIN_ORDER, packagingFee: MAX_FEE, handlingFee: MAX_FEE });
  });
  test("fees are charged only to a client that shows them", () => {
    const rules = { minOrderValue: 0, packagingFee: 10, handlingFee: 5 };
    assert.deepEqual(feesFor(rules, true), { packaging: 10, handling: 5 });
    assert.deepEqual(feesFor(rules, false), { packaging: 0, handling: 0 });
    assert.equal(clientShowsFees(headers("1")), true);
    assert.equal(clientShowsFees(headers(" 1 ")), true);
    assert.equal(clientShowsFees(headers("0")), false);
    assert.equal(clientShowsFees(headers(null)), false);
  });
  test("the minimum order says how much more to add", () => {
    const rules = { minOrderValue: 199, packagingFee: 0, handlingFee: 0 };
    assert.equal(shortOfMinimum(rules, 150), 49);
    assert.equal(shortOfMinimum(rules, 199), 0);
    assert.equal(shortOfMinimum(rules, 500), 0);
    assert.equal(belowMinimumMessage(rules, 150), "Orders start at \u20B9199. Add \u20B949 more to place this order.");
  });
});

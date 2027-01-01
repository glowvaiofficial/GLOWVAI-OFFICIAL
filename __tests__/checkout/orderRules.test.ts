import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ORDER_RULES, NO_ORDER_RULES, MAX_FEE, MAX_MIN_ORDER, belowMinimumMessage, cleanOrderRules, clientShowsFees, feesFor, shortOfMinimum } from "../../lib/shop/orderRules";

const headers = (v: string | null) => ({ get: (n: string) => (n === "x-glowvai-fees" ? v : null) });

describe("owner order rules", () => {
  test("nothing is saved: small orders are accepted, 199 is only suggested, and there are no fees", () => {
    assert.deepEqual(cleanOrderRules(null), DEFAULT_ORDER_RULES);
    assert.deepEqual(cleanOrderRules({}), DEFAULT_ORDER_RULES);
    assert.deepEqual(feesFor(DEFAULT_ORDER_RULES, true), { packaging: 0, handling: 0 });
    assert.equal(shortOfMinimum(DEFAULT_ORDER_RULES, 1), 0);
    assert.equal(DEFAULT_ORDER_RULES.nudgeOrderValue, 199);
    assert.equal(cleanOrderRules({ nudgeOrderValue: 0 }).nudgeOrderValue, 0, "the owner can switch it off");
    assert.equal(cleanOrderRules({ minOrderValue: 199 }).minOrderValue, 199, "and set a real minimum");
  });
  test("values are whole rupees, never negative, and capped", () => {
    assert.deepEqual(cleanOrderRules({ minOrderValue: "199.6", packagingFee: 12.4, handlingFee: "5", nudgeOrderValue: 249 }), { minOrderValue: 200, packagingFee: 12, handlingFee: 5, nudgeOrderValue: 249 });
    assert.deepEqual(cleanOrderRules({ minOrderValue: -5, packagingFee: "abc", handlingFee: null, nudgeOrderValue: -1 }), NO_ORDER_RULES);
    assert.deepEqual(cleanOrderRules({ minOrderValue: 9e9, packagingFee: 9e9, handlingFee: 9e9, nudgeOrderValue: 9e9 }), { minOrderValue: MAX_MIN_ORDER, packagingFee: MAX_FEE, handlingFee: MAX_FEE, nudgeOrderValue: MAX_MIN_ORDER });
  });
  test("fees are charged only to a client that shows them", () => {
    const rules = { ...NO_ORDER_RULES, packagingFee: 10, handlingFee: 5 };
    assert.deepEqual(feesFor(rules, true), { packaging: 10, handling: 5 });
    assert.deepEqual(feesFor(rules, false), { packaging: 0, handling: 0 });
    assert.equal(clientShowsFees(headers("1")), true);
    assert.equal(clientShowsFees(headers(" 1 ")), true);
    assert.equal(clientShowsFees(headers("0")), false);
    assert.equal(clientShowsFees(headers(null)), false);
  });
  test("the minimum order says how much more to add", () => {
    const rules = { ...NO_ORDER_RULES, minOrderValue: 199 };
    assert.equal(shortOfMinimum(rules, 150), 49);
    assert.equal(shortOfMinimum(rules, 199), 0);
    assert.equal(shortOfMinimum(rules, 500), 0);
    assert.equal(belowMinimumMessage(rules, 150), "Orders start at \u20B9199. Add \u20B949 more to place this order.");
  });
});

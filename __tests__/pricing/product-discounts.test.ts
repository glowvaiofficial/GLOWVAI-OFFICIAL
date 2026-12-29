import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { discountedPrice, nextDiscountChange, priceWithDiscount, readDiscountRule, readDiscountRules, type DiscountRule } from "../../lib/pricing/productDiscounts";

const NOW = 1_800_000_000_000;
const rule = (over: Partial<DiscountRule> = {}): DiscountRule => ({ id: "rule-1", scope: "all", target: null, percent: 10, startsAt: NOW - 1000, endsAt: null, enabled: true, ...over });
const serum = { id: "p1", category: "Skincare", price: 500, mrp: 500 };
const price = (rules: DiscountRule[], p = serum, now = NOW) => priceWithDiscount(rules, p, now);

describe("product discounts", () => {
  test("2% and 30% are accepted; 1%, 31% and part percentages are not", () => {
    for (const percent of [2, 30]) assert.equal(readDiscountRule(rule({ percent }))?.percent, percent);
    for (const percent of [1, 31, 0, -5, 10.5, NaN]) assert.equal(readDiscountRule(rule({ percent })), null);
  });
  test("a damaged list never changes a price", () => {
    for (const raw of [null, {}, { rules: "x" }, { rules: [null, { id: "rule-1" }, rule({ scope: "product", target: null }), rule({ endsAt: 5 })] }]) assert.deepEqual(readDiscountRules(raw), []);
  });
  // The same prices are pinned in the admin console and in the app.
  test("price is the MRP minus the percentage, to the nearest rupee", () => {
    assert.deepEqual([[500, 10], [499, 15], [333, 2], [650, 30], [1, 30], [445, 10]].map(([m, p]) => discountedPrice(m, p)), [450, 424, 326, 455, 1, 401]);
  });
  test("product beats category beats all, and they never add up", () => {
    const all = rule({ id: "all-1", percent: 30 });
    const cat = rule({ id: "cat-1", scope: "category", target: "skincare", percent: 20 });
    const own = rule({ id: "own-1", scope: "product", target: "p1", percent: 5 });
    assert.equal(price([all]).price, 350);
    assert.equal(price([all, cat]).price, 400);
    assert.deepEqual([price([all, cat, own]).price, price([own, cat, all]).rule?.id], [475, "own-1"]);
    assert.equal(price([cat, own], { ...serum, id: "p2", category: "Hair" }).rule, null);
  });
  test("paused, not started and ended rules do nothing; the MRP comes back by itself at the end", () => {
    const r = rule({ endsAt: NOW + 60_000 });
    assert.equal(price([r]).price, 450);
    assert.equal(price([r], serum, NOW + 60_000).price, 500);
    assert.equal(price([{ ...r, enabled: false }]).price, 500);
    assert.equal(price([rule({ startsAt: NOW + 1 })]).price, 500);
    assert.equal(nextDiscountChange([r, rule({ startsAt: NOW + 5 })], NOW), NOW + 5);
  });
  test("a product already cheaper than the discount keeps its price", () => {
    assert.deepEqual(price([rule()], { ...serum, price: 400 }), { price: 400, rule: null });
    assert.equal(price([rule({ percent: 30 })], { ...serum, price: 400 }).price, 350);
  });
});

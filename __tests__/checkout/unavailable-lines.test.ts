import { test } from "node:test";
import assert from "node:assert/strict";
import { readUnavailableIds, refusedProductIds, unavailableNote } from "@/glowvai-app/features/commerce/lib/unavailableLines";

test("only a 409 UNAVAILABLE_NEARBY answer names refused products", () => {
  const data = { ok: false, code: "UNAVAILABLE_NEARBY", unavailableProductIds: ["p1", "", 7, "p2"] };
  assert.deepEqual(refusedProductIds({ status: 409, data }), ["p1", "p2"]);
  assert.deepEqual(refusedProductIds({ status: 409, data: { ...data, code: "OUT_OF_STOCK" } }), []);
  assert.deepEqual(refusedProductIds({ status: 200, data }), []);
  assert.deepEqual(refusedProductIds({ status: 409, data: { code: "UNAVAILABLE_NEARBY" } }), []);
  assert.deepEqual(refusedProductIds({ status: 0, data: null }), []);
});

test("the cart reads the ids from its params and ignores anything else", () => {
  assert.deepEqual(readUnavailableIds({ unavailableProductIds: ["p1"] }), ["p1"]);
  for (const params of [null, undefined, {}, { unavailableProductIds: "p1" }]) assert.deepEqual(readUnavailableIds(params), []);
});

test("the message names every item and says what to do", () => {
  assert.equal(unavailableNote([{ name: "Face Wash" }]), "Unavailable near you right now: Face Wash. Remove it or change your address to continue.");
  assert.equal(
    unavailableNote([{ name: "Face Wash" }, { name: "Serum", variantLabel: "30 ml" }], true),
    "Unavailable near you right now: Face Wash, Serum (30 ml). Remove them or try again later.",
  );
});

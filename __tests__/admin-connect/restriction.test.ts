import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { RESTRICTED_COLLECTION, isCustomerRestricted } from "../../lib/shop/restriction";
import { placeOrderCore } from "../../lib/shop/orderCore";

describe("isCustomerRestricted", () => {
  test("a normal customer is not restricted", () => {
    assert.equal(isCustomerRestricted({ phone: "x" }, undefined), false);
    assert.equal(isCustomerRestricted(undefined, undefined), false);
    assert.equal(isCustomerRestricted(null, null), false);
  });
  test("the admin overlay restricts", () => {
    assert.equal(isCustomerRestricted({}, { restricted: true }), true);
  });
  test("the user record can restrict on its own", () => {
    assert.equal(isCustomerRestricted({ restricted: true }, undefined), true);
  });
  test("a saved overlay value wins, so lifting a restriction works", () => {
    assert.equal(isCustomerRestricted({ restricted: true }, { restricted: false }), false);
  });
  test("an overlay without the field falls back to the user record; junk values do not restrict", () => {
    assert.equal(isCustomerRestricted({ restricted: true }, { id: "u1" }), true);
    assert.equal(isCustomerRestricted({ restricted: "yes" }, { restricted: "true" }), false);
  });
});

// A store that answers only the two reads the restriction check makes. Anything else would throw, which proves the order
// is refused before any pricing, stock or write.
function fakeStore(users: Record<string, unknown>, overlays: Record<string, unknown>) {
  const ref = (col: string, id: string) => ({ col, id });
  return {
    collection: (col: string) => ({ doc: (id: string) => ref(col, id) }),
    getAll: async (...refs: { col: string; id: string }[]) =>
      refs.map((r) => {
        const data = (r.col === "users" ? users : r.col === RESTRICTED_COLLECTION ? overlays : {})[r.id];
        return { exists: data !== undefined, data: () => data };
      }),
  };
}

const input = { uid: "u1", lines: [{ productId: "p1", variantId: null, quantity: 1 }], addressId: null, deliverySlotId: null, paymentMethod: "COD" as const, couponCode: "", tipRaw: 0, coinsRequested: 0 };

describe("placeOrderCore and a restricted customer", () => {
  test("is refused with 403 ACCOUNT_RESTRICTED before anything else is read", async () => {
    const store = fakeStore({}, { u1: { restricted: true } });
    const result = await placeOrderCore(store as never, input as never);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 403);
      assert.equal(result.code, "ACCOUNT_RESTRICTED");
      assert.match(result.error, /contact GlowVai support/);
    }
  });
  test("a restriction on the user record alone also refuses", async () => {
    const result = await placeOrderCore(fakeStore({ u1: { restricted: true } }, {}) as never, input as never);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "ACCOUNT_RESTRICTED");
  });
  test("a lifted restriction gets past the check (and then fails on the missing address, not on the account)", async () => {
    const result = await placeOrderCore(fakeStore({ u1: { restricted: true } }, { u1: { restricted: false } }) as never, input as never);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.notEqual(result.code, "ACCOUNT_RESTRICTED");
      assert.equal(result.code, "VALIDATION");
    }
  });
});

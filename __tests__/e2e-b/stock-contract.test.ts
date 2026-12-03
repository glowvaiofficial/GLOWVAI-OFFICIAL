// The admin Inventory module (admin repo, src/data/realStock.ts) reads and writes these shop and vendor fields. This test pins
// the shapes it relies on, so a change here shows up before the admin reads the wrong thing.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { lineKeyOf, orderReservationFor } from "../../lib/shop/variants";
import { neededStock } from "../../lib/vendor/orders";

describe("stock shapes the admin Inventory module reads", () => {
  test("a checkout reservation keeps platform lines {productId, quantity}, option lines and a null releasedAt", () => {
    const r = orderReservationFor({
      decrements: [{ productId: "p1", quantity: 3, before: 10, after: 7 }],
      variantWrites: [{ productId: "p2", variants: [], changes: [{ productId: "p2", variantId: "v1", quantity: 2, before: 5, after: 3 }] }] as never,
    });
    assert.deepEqual(r.platform, [{ productId: "p1", quantity: 3 }]);
    assert.deepEqual(r.variants, [{ productId: "p2", variantId: "v1", quantity: 2 }]);
    assert.equal(r.releasedAt, null);
  });

  test("a store line key is the product id, or productId::variantId for one option", () => {
    assert.equal(lineKeyOf("p1", null), "p1");
    assert.equal(lineKeyOf("p1", "v1"), "p1::v1");
  });

  test("accept reserves per line key: the quantity the admin counts as reserved for that store", () => {
    const need = neededStock({ items: [{ productId: "p1", quantity: 2 }, { productId: "p1", quantity: 1 }, { productId: "p2", variantId: "v1", quantity: 4 }] });
    assert.equal(need.get("p1")?.quantity, 3);
    assert.equal(need.get("p2::v1")?.quantity, 4);
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { decideCartPut, readStoredLines } from "../../lib/shop/cartSync";

test("write when base is current, merges duplicate lines and caps quantity", () => {
  const d = decideCartPut({ lines: [{ productId: "p1", quantity: 6 }, { productId: "p1", quantity: 9 }], baseUpdatedAt: 5 }, 5);
  assert.equal(d.kind, "write");
  if (d.kind === "write") assert.deepEqual(d.lines, [{ productId: "p1", variantId: null, quantity: 10 }]);
});
test("conflict when the saved bag is newer than the base", () => {
  assert.equal(decideCartPut({ lines: [], baseUpdatedAt: 4 }, 5).kind, "conflict");
});
test("an empty bag is a valid write (clears it)", () => {
  assert.equal(decideCartPut({ lines: [], baseUpdatedAt: 0 }, 0).kind, "write");
});
test("rejects junk", () => {
  assert.equal(decideCartPut(null, 0).kind, "invalid");
  assert.equal(decideCartPut({ lines: "x", baseUpdatedAt: 0 }, 0).kind, "invalid");
  assert.equal(decideCartPut({ lines: [{ productId: "p1", quantity: 0 }], baseUpdatedAt: 0 }, 0).kind, "invalid");
  assert.equal(decideCartPut({ lines: [], baseUpdatedAt: -1 }, 0).kind, "invalid");
  assert.equal(decideCartPut({ lines: new Array(41).fill({ productId: "p1", quantity: 1 }), baseUpdatedAt: 0 }, 0).kind, "invalid");
});
test("stored lines that are malformed read as empty", () => {
  assert.deepEqual(readStoredLines(undefined), []);
  assert.deepEqual(readStoredLines({ lines: [{ productId: "", quantity: 1 }] }), []);
  assert.equal(readStoredLines({ lines: [{ productId: "p1", variantId: "v1", quantity: 2 }] }).length, 1);
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { stockToSave } from "../../lib/vendor/validation";

describe("saving stock that an order moved meanwhile", () => {
  test("an older app sends no expected number: the typed stock is saved", () => assert.equal(stockToSave({ stock: 10 }, 7), 10));
  test("nothing moved: the typed stock is saved", () => assert.equal(stockToSave({ stock: 10, expectedStock: 8 }, 8), 10));
  test("only the switch was changed: the real stock stays", () => assert.equal(stockToSave({ stock: 8, expectedStock: 8 }, 7), 7));
  test("a typed number for an old stock is not saved over an order", () => assert.equal(stockToSave({ stock: 10, expectedStock: 8 }, 7), null));
  test("the same save sent twice is not a conflict", () => assert.equal(stockToSave({ stock: 10, expectedStock: 8 }, 10), 10));
});

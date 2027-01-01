// The customer's own unpaid order must not make the last unit look sold out, and a payment that arrives after its stock was
// given back records only what it could take again.
import { register } from "node:module";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FakeStore, asFirestore } from "../variants/fakeStore";
import type { ProductStock } from "../../lib/shop/platformStock";

register("../variants/server-only-stub.mjs", import.meta.url);
const { withOwnHolds, closeExpiredUnpaid } = await import("../../lib/shop/pendingOrders");
const { retakeStockTx, releaseStockTx } = await import("../../lib/shop/platformStockTx");

const NOW = 1_800_000_000_000;
const held = (o: Record<string, unknown> = {}) => ({
  userId: "u1", status: "PAYMENT_PENDING", createdAt: NOW - 60_000, payment: { method: "ONLINE", status: "PENDING" }, pricing: { grandTotal: 500 },
  stockReservation: { platform: [{ productId: "serum", quantity: 1 }], releasedAt: null }, events: [], ...o,
});

describe("the customer's own unpaid order", () => {
  const stock = () => new Map<string, ProductStock | undefined>([["serum", { stock: 0 }]]);
  test("its units count as free in the first check", async () => {
    const store = new FakeStore({ "orders/GV-1": held() });
    assert.equal((await withOwnHolds(asFirestore(store), "u1", stock())).get("serum")?.stock, 1);
  });
  test("another customer's hold, a paid order and given-back stock do not", async () => {
    for (const o of [held({ userId: "u2" }), held({ status: "PLACED" }), held({ stockReservation: { platform: [{ productId: "serum", quantity: 1 }], releasedAt: NOW } })]) {
      const store = new FakeStore({ "orders/GV-1": o });
      assert.equal((await withOwnHolds(asFirestore(store), "u1", stock())).get("serum")?.stock, 0);
    }
  });
});

describe("closeExpiredUnpaid", () => {
  test("closes only orders whose payment time is over", async () => {
    const store = new FakeStore({ "products/serum": { stock: 0 }, "orders/GV-1": held(), "orders/GV-2": held({ createdAt: NOW - 31 * 60_000 }) });
    assert.equal(await closeExpiredUnpaid(asFirestore(store), NOW), 1);
    assert.equal(store.get("orders/GV-1")?.status, "PAYMENT_PENDING");
    assert.equal(store.get("orders/GV-2")?.status, "CANCELLED");
    assert.equal(store.product("serum").stock, 1);
  });
});

describe("a short retake", () => {
  test("a later cancel gives back only what was taken again", async () => {
    const store = new FakeStore({ "products/serum": { stock: 1 } });
    const fs = asFirestore(store);
    const out = await fs.runTransaction((tx) => retakeStockTx(tx, fs, { platform: [{ productId: "serum", quantity: 3 }], releasedAt: NOW }, NOW));
    assert.deepEqual(out.patch["stockReservation.platform"], [{ productId: "serum", quantity: 1 }]);
    assert.equal(store.product("serum").stock, 0);
    await fs.runTransaction((tx) => releaseStockTx(tx, fs, { platform: out.patch["stockReservation.platform"], releasedAt: null }, NOW));
    assert.equal(store.product("serum").stock, 1);
  });
});

// The customer's own cancel of an unpaid online order goes through closeUnpaidOrder (mode CUSTOMER), the same code as the
// 30 minute expiry. Run against the in-memory store: stock comes back once, only the owner can close it, and a paid or
// already closed order is never touched.
import { register } from "node:module";
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FakeStore, asFirestore } from "../variants/fakeStore";

register("../variants/server-only-stub.mjs", import.meta.url);
const { closeUnpaidOrder } = await import("../../lib/shop/pendingOrders");

const NOW = 1_800_000_000_000;
const reservation = () => ({ vendorUid: null, items: [{ productId: "serum", quantity: 2 }], decrements: [{ productId: "serum", quantity: 2 }] });

function shop(order: Record<string, unknown> = {}): FakeStore {
  return new FakeStore({
    "products/serum": { status: "PUBLISHED", stock: 3 },
    "orders/GV-1": {
      userId: "u1",
      status: "PAYMENT_PENDING",
      createdAt: NOW - 60_000,
      payment: { method: "ONLINE", status: "PENDING" },
      pricing: { coinsRedeemed: 0, grandTotal: 500 },
      stockReservation: reservation(),
      events: [],
      ...order,
    },
  });
}
const order = (s: FakeStore) => s.get("orders/GV-1") as Record<string, unknown>;

describe("customer cancel of an unpaid order", () => {
  test("the owner closes it inside the window and the order records the customer", async () => {
    const store = shop();
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "CUSTOMER", NOW, "u1"), true);
    const o = order(store);
    assert.equal(o.status, "CANCELLED");
    assert.equal(o.cancelledBy, "customer");
    assert.equal(o.closedUnpaid, "CUSTOMER");
    assert.equal(typeof o["stockReservation.releasedAt"], "number"); // the stub keeps dotted update keys flat
  });
  test("a second cancel changes nothing and stock is not given back twice", async () => {
    const store = shop();
    await closeUnpaidOrder(asFirestore(store), "GV-1", "CUSTOMER", NOW, "u1");
    const stockAfterFirst = store.product("serum").stock;
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "CUSTOMER", NOW + 1000, "u1"), false);
    assert.equal(store.product("serum").stock, stockAfterFirst);
  });
  test("another customer cannot close it", async () => {
    const store = shop();
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "CUSTOMER", NOW, "intruder"), false);
    assert.equal(order(store).status, "PAYMENT_PENDING");
    assert.equal(store.product("serum").stock, 3);
  });
  test("a paid order is never closed", async () => {
    const store = shop({ payment: { method: "ONLINE", status: "PAID" } });
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "CUSTOMER", NOW, "u1"), false);
    assert.equal(order(store).status, "PAYMENT_PENDING");
  });
  test("a placed order and a missing order are not touched", async () => {
    const placed = shop({ status: "PLACED" });
    assert.equal(await closeUnpaidOrder(asFirestore(placed), "GV-1", "CUSTOMER", NOW, "u1"), false);
    assert.equal(await closeUnpaidOrder(asFirestore(shop()), "GV-404", "CUSTOMER", NOW, "u1"), false);
  });
  test("the expiry still only closes after the window and records the system", async () => {
    const store = shop();
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "EXPIRED", NOW), false);
    assert.equal(await closeUnpaidOrder(asFirestore(store), "GV-1", "EXPIRED", NOW + 31 * 60_000), true);
    assert.equal(order(store).cancelledBy, "system");
  });
});

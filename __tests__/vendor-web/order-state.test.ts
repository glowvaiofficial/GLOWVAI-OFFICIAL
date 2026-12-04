import { test } from "node:test";
import assert from "node:assert/strict";
import { ORDER_STATE_STYLE, flowSteps, offerCountdown, orderStateOf, packTimer } from "../../lib/vendor-web/ops/orderState";
import { ordersInScreenTab, screenTabCounts } from "../../lib/vendor-web/ops/merge";
import type { OpsOrder } from "../../lib/vendor-web/ops/types";

const o = (p: Partial<OpsOrder>) => ({ orderId: "a", reference: "GV-1", status: "VENDOR_ACCEPTED", isOffer: false, cancelled: false, placedAt: 1, updatedAt: 1, items: [], ...p }) as OpsOrder;

test("state mapping", () => {
  assert.equal(orderStateOf(o({ isOffer: true, status: "PLACED" })), "OFFER");
  assert.equal(orderStateOf(o({})), "PREPARING");
  assert.equal(orderStateOf(o({ status: "PACKED" })), "PACKED");
  assert.equal(orderStateOf(o({ status: "READY_FOR_PICKUP" })), "READY");
  assert.equal(orderStateOf(o({ status: "READY_FOR_PICKUP", dispatch: { state: "RIDER_ASSIGNED" } })), "RIDER_ASSIGNED");
  assert.equal(orderStateOf(o({ status: "OUT_FOR_DELIVERY" })), "OUT");
  assert.equal(orderStateOf(o({ status: "DELIVERED" })), "DELIVERED");
  assert.equal(orderStateOf(o({ cancelled: true })), "CANCELLED");
});

test("countdown turns red in the last 30 s; pack timer colours", () => {
  assert.equal(offerCountdown(100_000, 0).tone, "blue");
  assert.equal(offerCountdown(100_000, 70_001).tone, "red");
  assert.equal(offerCountdown(100_000, 200_000).overdue, true);
  const T = 1_000_000;
  assert.equal(packTimer(T + 6 * 60_000, T)?.tone, "green");
  assert.equal(packTimer(T + 3 * 60_000, T)?.tone, "blue");
  assert.equal(packTimer(T + 60_000, T)?.tone, "red");
  assert.equal(packTimer(T - 1000, T)?.overdue, true);
  assert.equal(packTimer(null, T), null);
});

test("five steps and four screen tabs", () => {
  const s = flowSteps(o({ status: "PACKED", stageTimes: { placedAt: 1, acceptedAt: 5, packedAt: 6, readyAt: null, riderAssignedAt: null, pickedUpAt: null, deliveredAt: null, cancelledAt: null } }));
  assert.deepEqual(s.map((x) => x.done), [true, true, false, false, false]);
  assert.equal(s[2].current, true);
  const book = { a: o({ orderId: "a", cancelled: true }), b: o({ orderId: "b", isOffer: true, offerExpiresAt: 9 }), c: o({ orderId: "c", isOffer: true, offerExpiresAt: 3 }) };
  assert.deepEqual(screenTabCounts(book), { offers: 2, preparing: 0, packed: 0, completed: 1 });
  assert.deepEqual(ordersInScreenTab(book, "offers").map((x) => x.orderId), ["c", "b"]);
});

test("every state has a cool colour set", () => {
  for (const s of Object.values(ORDER_STATE_STYLE)) assert.match(s.chipBg + s.chipText + s.tint + s.accent, /^(#[0-9A-Fa-f]{6}){4}$/);
});

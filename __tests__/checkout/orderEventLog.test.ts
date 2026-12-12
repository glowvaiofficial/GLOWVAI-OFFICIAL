import test from "node:test";
import assert from "node:assert/strict";
import { buildRecord, EVENT_LOG, eventIdOf, isLegalTransition } from "../../lib/shop/orderEventLog";

test("today's real order path is legal end to end", () => {
  const path = [null, "PLACED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"];
  for (let i = 1; i < path.length; i++) assert.equal(isLegalTransition(path[i - 1], path[i]!), true, `${path[i - 1]} -> ${path[i]}`);
});
test("cancel is allowed before pickup, not after delivery; a jump is flagged", () => {
  assert.equal(isLegalTransition("PLACED", "CANCELLED"), true);
  assert.equal(isLegalTransition("VENDOR_ACCEPTED", "CANCELLED"), true);
  assert.equal(isLegalTransition("DELIVERED", "CANCELLED"), false);
  assert.equal(isLegalTransition("PLACED", "DELIVERED"), false);
  assert.equal(isLegalTransition("PLACED", "PLACED"), true);
  assert.equal(isLegalTransition(null, "DELIVERED"), false);
  assert.equal(isLegalTransition(null, "PAYMENT_PENDING"), true);
});
test("every shop order event has a log meaning; moments carry no new state", () => {
  for (const e of ["rider_assigned", "placed", "accepted", "packed", "out_for_delivery", "departed", "arrived", "delivered", "rejected", "cancelled", "delivery_failed", "refund_initiated", "refund_completed"]) assert.ok(EVENT_LOG[e], e);
  assert.equal(EVENT_LOG.departed.to, null);
});
test("records are idempotent by id and mark illegal moves", () => {
  assert.equal(eventIdOf("GV-1", "ORDER_PACKED"), "GV-1__ORDER_PACKED");
  const bad = buildRecord("GV-1", "DELIVERY_COMPLETED", "DELIVERED", "PLACED", "Rider", 5);
  assert.equal(bad.legal, false);
  assert.equal(buildRecord("GV-1", "RIDER_ARRIVED", null, "OUT_FOR_DELIVERY", "Rider", 6).legal, true);
});

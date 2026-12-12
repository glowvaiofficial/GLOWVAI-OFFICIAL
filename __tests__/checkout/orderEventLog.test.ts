import test from "node:test";
import assert from "node:assert/strict";
import { buildRecord, EVENT_LOG, eventIdOf, isLegalTransition, sourceOf } from "../../lib/shop/orderEventLog";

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

test("the log names the application behind each event and carries the ids, never names or contacts", () => {
  assert.equal(sourceOf("Customer"), "customer_app");
  assert.equal(sourceOf("Vendor netquorax"), "vendor_app");
  assert.equal(sourceOf("Delivery partner"), "rider_app");
  assert.equal(sourceOf("Staff Ravi"), "admin");
  assert.equal(sourceOf("Payment provider"), "payment_provider");
  assert.equal(sourceOf("System"), "system");
  const r = buildRecord("GV-1", "VENDOR_ACCEPTED", "VENDOR_ACCEPTED", "PLACED", "Vendor x", 1, { customerId: "u1", vendorId: "v1" });
  assert.deepEqual([r.customerId, r.vendorId, r.partnerId, r.source], ["u1", "v1", null, "vendor_app"]);
});
test("payment, inventory, vendor-notification and assignment events exist and do not move the state (except payment pending)", () => {
  for (const e of ["inventory_reserved", "payment_success", "payment_failed", "vendor_notified", "assignment_requested"]) assert.equal(EVENT_LOG[e].to, null, e);
  assert.equal(EVENT_LOG.payment_pending.to, "PAYMENT_PENDING");
  assert.equal(isLegalTransition("PAYMENT_PENDING", "PLACED"), true);
});

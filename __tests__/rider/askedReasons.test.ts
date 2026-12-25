import { test } from "node:test";
import assert from "node:assert/strict";
import { readReason, RIDER_LATE_REASONS, RIDER_OFFLINE_REASONS, RIDER_PASS_REASONS, tripLateMinutes } from "../../lib/shop/askedReasons";
import { DECLINE_REASONS } from "../../lib/rider/rules";
import { trackingView } from "../../lib/shop/tracking";

test("a listed answer is read; anything else, or Other without a note, is not", () => {
  assert.deepEqual(readReason(RIDER_OFFLINE_REASONS, "BREAK", "ignored"), { code: "BREAK", note: "", text: "Taking a break" });
  assert.equal(readReason(RIDER_OFFLINE_REASONS, "toString", ""), null);
  assert.equal(readReason(RIDER_OFFLINE_REASONS, undefined, ""), null);
  assert.equal(readReason(RIDER_LATE_REASONS, "OTHER", " a "), null);
  assert.deepEqual(readReason(RIDER_LATE_REASONS, "OTHER", " Road <closed> "), { code: "OTHER", note: "Road closed", text: "Road closed" });
  assert.deepEqual(Object.keys(RIDER_PASS_REASONS), [...DECLINE_REASONS]);
});

test("a trip is late only past its plan and the grace", () => {
  const start = 1_800_000_000_000;
  const min = 60_000;
  assert.equal(tripLateMinutes(start, 10, start + 25 * min), 0);
  assert.equal(tripLateMinutes(start, 10, start + 27 * min), 2);
  assert.equal(tripLateMinutes(start, null, start + 36 * min), 1);
  assert.equal(tripLateMinutes(0, 10, start), 0);
});

test("the customer's tracking never shows what a store or rider told the team", () => {
  const events = [
    { at: 1, actor: "Customer", event: "Order placed" },
    { at: 2, actor: "Vendor A", event: "Order declined by the store (STORE_BUSY)" },
    { at: 3, actor: "Delivery partner", event: "R passed on the offer: Too far", internal: true },
  ];
  assert.deepEqual(trackingView({ status: "PLACED", events }, null, "GV-1").timeline.map((t) => t.label), ["Order placed"]);
});

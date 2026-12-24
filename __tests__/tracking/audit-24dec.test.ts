// Bugs found in the 24 Dec order-flow audit: the picked window was never shown, "On time" was shown with nothing to be on
// time for, and old open orders could hide new offers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { liveTrackingView, timing, trackingView } from "../../lib/shop/tracking";
import { publicTrackingView } from "../../lib/shop/trackingShare";
import { offerPoolStart } from "../../lib/vendor/offerPool";

const NOW = Date.UTC(2026, 11, 24, 16, 0); // 9:30 pm IST
const H = 3_600_000;
const slot = { kind: "window", startsAt: NOW + 12 * H, endsAt: NOW + 15 * H };
const live = (order: Record<string, unknown>) =>
  liveTrackingView({ order: { userId: "u", createdAt: NOW, ...order }, overlay: null, orderId: "GV-261224-AAAAAA", now: NOW, rider: null, riderFirstName: null, store: null, storePhone: null });

test("the window picked at checkout (startsAt, endsAt) reaches both tracking views", () => {
  const order = { status: "PLACED", createdAt: NOW, deliverySlot: slot };
  assert.deepEqual(trackingView(order, null, "GV-261224-AAAAAA").expectedWindow, { from: slot.startsAt, to: slot.endsAt });
  assert.deepEqual(publicTrackingView(order, null, "GV-261224-AAAAAA", NOW).expectedWindow, { from: slot.startsAt, to: slot.endsAt });
  assert.equal(trackingView({ ...order, deliverySlot: { ...slot, kind: "express" } }, null, "GV-261224-AAAAAA").expectedWindow, null);
});

test("no 'on time' while no store has the order, or with nothing to measure against", () => {
  assert.equal(live({ status: "PLACED", deliverySlot: slot }).timing, null);
  assert.equal(live({ status: "PLACED", offerStartedAt: NOW + 11 * H, openingAt: NOW + 11 * H }).timing, null);
  assert.equal(live({ status: "VENDOR_ACCEPTED", vendorId: "v" }).timing, null);
  assert.equal(live({ status: "VENDOR_ACCEPTED", vendorId: "v", deliverySlot: slot }).timing, "on_time");
});

test("delayed: a recorded delay, or a window that has passed", () => {
  const base = { delay: null, stage: 4 as const, cancelled: false, minutes: null, window: null, now: NOW };
  assert.equal(timing({ ...base, delay: {} }), "delayed");
  assert.equal(timing({ ...base, window: { from: NOW - 3 * H, to: NOW - H } }), "delayed");
  assert.equal(timing({ ...base, delay: {}, cancelled: true }), null);
  assert.equal(timing({ ...base, stage: 9, delay: {} }), null);
});

test("waiting orders are read from the day 14 days ago, in India time", () => {
  assert.equal(offerPoolStart(NOW), "GV-261210");
  assert.equal(offerPoolStart(Date.UTC(2026, 11, 24, 19, 0)), "GV-261211"); // 00:30 IST on 25 Dec
  assert.ok("GV-261224-0A" > offerPoolStart(NOW) && "GV-261209-FF" < offerPoolStart(NOW));
});

test("a customer cancelling a paid order is refunded automatically, or by staff when there is no Razorpay payment, marked in the same transaction as the cancel", async () => {
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../../app/api/shop/orders/[id]/cancel/route.ts", import.meta.url), "utf8");
  assert.match(route, /status: "CANCELLED",[\s\S]*autoRefundPatch\(refundPaymentId, "customer_cancel", now\)[\s\S]*refundRequested: \{ at: now, reason, source: "customer_cancel" \}/);
  assert.match(route, /if \(refundPaymentId\) await runAfter\("cancel: refund", \(\) => refundLatePaymentLive\(store, id, refundPaymentId\)\)/);
});

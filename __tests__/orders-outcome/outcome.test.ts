import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildOutcomeView, cancelActorOf, maskReference, outcomeKindOf, refundSteps, successSteps } from "../../lib/shop/orderOutcome";

const T = 1_800_000_000_000;
const base = { status: "CANCELLED", payment: { method: "COD", status: "PENDING" }, pricing: { grandTotal: 499, coinsRedeemed: 0 }, events: [{ at: T, event: "Order cancelled: Ordered by mistake" }], updatedAt: T };

describe("who ended the order", () => {
  test("customer, store, glowvai, payment window", () => {
    assert.equal(cancelActorOf({ ...base, cancelledBy: "customer" }), "customer");
    assert.equal(cancelActorOf({ status: "VENDOR_REJECTED" }), "store");
    assert.equal(cancelActorOf({ ...base, cancelledBy: "system", closedUnpaid: "EXPIRED" }), "payment");
    assert.equal(cancelActorOf({ ...base }, { fulfilment: "CANCELLED" }), "glowvai");
    assert.equal(cancelActorOf({ ...base }), "unknown");
  });
  test("rejected vs cancelled vs unpaid vs success", () => {
    assert.equal(outcomeKindOf({ status: "VENDOR_REJECTED" }), "rejected");
    assert.equal(outcomeKindOf({ ...base, cancelledBy: "system", cancellationReason: "No store could accept" }), "rejected");
    assert.equal(outcomeKindOf({ ...base, cancelledBy: "customer" }), "cancelled");
    assert.equal(outcomeKindOf({ status: "PAYMENT_PENDING" }), "unpaid");
    assert.equal(outcomeKindOf({ status: "PLACED" }), "success");
  });
});

describe("steps", () => {
  test("success line follows the status", () => {
    assert.deepEqual(successSteps("PLACED").map((s) => s.state), ["current", "todo", "todo", "todo"]);
    assert.deepEqual(successSteps("PACKED").map((s) => s.state), ["done", "done", "current", "todo"]);
    assert.deepEqual(successSteps("DELIVERED").map((s) => s.state), ["done", "done", "done", "done"]);
  });
  test("refund steps", () => {
    assert.deepEqual(refundSteps("requested").map((s) => s.state), ["current", "todo", "todo", "todo"]);
    assert.deepEqual(refundSteps("sent").map((s) => s.state), ["done", "done", "current", "todo"]);
    assert.deepEqual(refundSteps("completed").map((s) => s.state), ["done", "done", "done", "done"]);
    assert.equal(refundSteps("failed")[2].state, "failed");
  });
  test("reference is masked", () => {
    assert.equal(maskReference("rfnd_AbC123xYz9"), "rfnd_••••xYz9");
    assert.equal(maskReference("abc"), null);
  });
});

describe("outcome view", () => {
  test("COD cancelled before delivery has no refund", () => {
    const v = buildOutcomeView("GV-1", { ...base, cancelledBy: "customer" }, null, []);
    assert.equal(v.kind, "cancelled");
    assert.equal(v.refund, null);
    assert.equal(v.endedAt, T);
  });
  test("online paid, cancelled, no refund yet: due", () => {
    const v = buildOutcomeView("GV-2", { ...base, cancelledBy: "customer", payment: { method: "ONLINE", status: "PAID" } }, null, []);
    assert.equal(v.refund?.stage, "requested");
    assert.equal(v.refund?.amount, 499);
  });
  test("online refund entries drive the stage and mask the reference", () => {
    const refunds = [{ status: "PROCESSED", amount: 499, at: T, updatedAt: T + 1000, razorpayRefundId: "rfnd_AbC123xYz9" }];
    const v = buildOutcomeView("GV-3", { ...base, status: "VENDOR_REJECTED", payment: { method: "ONLINE", status: "REFUNDED" }, refunds }, null, []);
    assert.equal(v.kind, "rejected");
    assert.equal(v.refund?.stage, "completed");
    assert.equal(v.refund?.reference, "rfnd_••••xYz9");
    const p = buildOutcomeView("GV-3", { ...base, payment: { method: "ONLINE", status: "PAID" }, refunds: [{ ...refunds[0], status: "PENDING" }] }, null, []);
    assert.equal(p.refund?.stage, "sent");
  });
  test("coins and stock only when the order says so", () => {
    const o = { ...base, pricing: { grandTotal: 400, coinsRedeemed: 50 }, coinsReleasedAt: T, stockReservation: { releasedAt: T } };
    assert.deepEqual(buildOutcomeView("GV-4", o, null, []).released, { stock: true, coins: 50 });
    assert.deepEqual(buildOutcomeView("GV-4", { ...o, coinsReleasedAt: null, stockReservation: {} }, null, []).released, { stock: false, coins: null });
  });
  test("cash refund recorded by admin and return refund", () => {
    const c = buildOutcomeView("GV-5", { ...base, status: "DELIVERED" }, { payment: "REFUNDED" }, []);
    assert.equal(c.refund?.mode, "cash");
    const r = buildOutcomeView("GV-6", { ...base, status: "DELIVERED" }, null, [{ type: "RETURN", status: "APPROVED", items: [{ unitPrice: 100, quantity: 2 }] }]);
    assert.equal(r.refund?.stage, "approved");
    assert.equal(r.refund?.amount, 200);
  });
});

describe("a refund that failed twice", () => {
  test("shows the money once, not once per try", () => {
    const tries = [T, T + 1000].map((at, i) => ({ requestId: `r-${i}`, razorpayRefundId: null, amount: 30, amountPaise: 3000, status: "FAILED", at, updatedAt: at }));
    const v = buildOutcomeView("GV-9", { ...base, pricing: { grandTotal: 30, coinsRedeemed: 0 }, payment: { method: "ONLINE", status: "PAID" }, refunds: tries }, null, []);
    assert.equal(v.refund?.stage, "failed");
    assert.equal(v.refund?.amount, 30);
  });
});

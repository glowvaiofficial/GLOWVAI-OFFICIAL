import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { planResolve, failureEventText, isOnlinePaid } from "../../lib/rider/failedRules";
import { deriveStage, STATUS_TEXT } from "../../lib/shop/tracking";
import { eventsForOrder, EVENT_TYPE } from "../../lib/shop/orderEventRules";
import { renderNotification } from "../../lib/shop/notifications/templates";
import { toneOfStatus } from "../../lib/shop/orderHistory";
import { outcomeKindOf } from "../../lib/shop/orderOutcome";
import type { Doc } from "../../lib/rider/rules";

const failed = (over: Doc = {}): Doc => ({ status: "DELIVERY_FAILED", deliveryPartnerId: "MP-001", deliveryPartnerName: "Ravi", payment: { method: "COD", status: "PENDING" }, ...over });
const P2 = { id: "MP-002", name: "Asha", active: true };

describe("resolving a failed delivery", () => {
  test("only an order in DELIVERY_FAILED can be resolved, and a reason is required", () => {
    assert.equal(planResolve(failed({ status: "OUT_FOR_DELIVERY" }), { action: "CANCEL", reason: "customer asked" }).ok, false);
    assert.equal(planResolve(failed(), { action: "CANCEL", reason: " " }).ok, false);
    assert.equal(planResolve(failed(), { action: "NOPE", reason: "customer asked" }).ok, false);
    assert.equal(planResolve(null, { action: "CANCEL", reason: "customer asked" }).ok, false);
  });
  test("re-attempt goes back to OUT_FOR_DELIVERY with the same or another active partner", () => {
    const same = planResolve(failed(), { action: "REATTEMPT", reason: "customer will be home" });
    assert.ok(same.ok && same.toStatus === "OUT_FOR_DELIVERY" && same.newPartner === null && !same.releaseStock);
    const other = planResolve(failed(), { action: "REATTEMPT", reason: "new rider", partner: P2 });
    assert.ok(other.ok && other.newPartner?.id === "MP-002");
    assert.equal(planResolve(failed(), { action: "REATTEMPT", reason: "new rider", partner: { ...P2, active: false } }).ok, false);
  });
  test("a different partner cannot take over after the first one collected cash", () => {
    const r = planResolve(failed({ cashCollectedAt: 5 }), { action: "REATTEMPT", reason: "new rider", partner: P2 });
    assert.ok(!r.ok && r.code === "CASH_HELD");
  });
  test("return to store and cancel return the stock; only an online paid order needs a refund", () => {
    const cod = planResolve(failed(), { action: "RETURN_TO_STORE", reason: "customer refused" });
    assert.ok(cod.ok && cod.toStatus === "RETURNED_TO_STORE" && cod.releaseStock && !cod.refundNeeded);
    const paid = planResolve(failed({ payment: { method: "RAZORPAY", status: "PAID" } }), { action: "CANCEL", reason: "address wrong" });
    assert.ok(paid.ok && paid.toStatus === "CANCELLED" && paid.refundNeeded && paid.releaseStock);
    assert.equal(isOnlinePaid({ payment: { method: "RAZORPAY", status: "PENDING" } }), false);
  });
});

describe("failed delivery everywhere the customer looks", () => {
  test("labels, stage, notification, tone", () => {
    assert.match(STATUS_TEXT.DELIVERY_FAILED, /could not deliver/);
    assert.equal(deriveStage({ status: "DELIVERY_FAILED", rider: null, customer: null } as never).stage, null);
    assert.equal(deriveStage({ status: "RETURNED_TO_STORE", rider: null, customer: null } as never).cancelled, true);
    assert.equal(renderNotification("delivery_failed")?.title, "Delivery attempt failed");
    assert.equal(EVENT_TYPE.delivery_failed, "delivery_failed");
    assert.equal(toneOfStatus("RETURNED_TO_STORE"), "cancelled");
    assert.equal(outcomeKindOf({ status: "RETURNED_TO_STORE" }), "cancelled");
    assert.match(failureEventText("REFUSED"), /refused/);
  });
  test("catch-up sends the failed notification for a recent DELIVERY_FAILED order", () => {
    const now = Date.now();
    assert.deepEqual(eventsForOrder({ status: "DELIVERY_FAILED", updatedAt: now - 1000 }, null, now), ["delivery_failed"]);
    assert.deepEqual(eventsForOrder({ status: "RETURNED_TO_STORE", updatedAt: now - 1000 }, null, now), ["cancelled"]);
  });
});

import { cashSummary } from "../../lib/rider/rules";
describe("cash in hand", () => {
  test("collected minus deposited, per collection, never negative", () => {
    const s = cashSummary([{ amount: 500, deposited: 500 }, { amount: 300, deposited: 100 }, { amount: 200 }, { amount: 100, deposited: 999 }]);
    assert.deepEqual(s, { collected: 1100, deposited: 700, balance: 400, orders: 4, pendingOrders: 2 });
    assert.deepEqual(cashSummary([]), { collected: 0, deposited: 0, balance: 0, orders: 0, pendingOrders: 0 });
  });
});

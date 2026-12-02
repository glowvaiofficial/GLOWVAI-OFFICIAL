import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { customerPaymentStatus } from "../../lib/shop/orderPayment";

describe("customerPaymentStatus", () => {
  test("a cash refund recorded by staff shows as REFUNDED", () => {
    assert.equal(customerPaymentStatus("PAID", { payment: "REFUNDED", refund: "COMPLETED" }), "REFUNDED");
  });
  test("a partial refund shows as PARTIALLY_REFUNDED", () => {
    assert.equal(customerPaymentStatus("PAID", { payment: "PARTIALLY_REFUNDED" }), "PARTIALLY_REFUNDED");
  });
  test("the overlay cannot turn a payment into PAID or anything else", () => {
    assert.equal(customerPaymentStatus("PENDING", { payment: "PAID" }), "PENDING");
    assert.equal(customerPaymentStatus("PAID", { payment: "FAILED" }), "PAID");
  });
  test("no overlay keeps the order's own status; a missing status is PENDING", () => {
    assert.equal(customerPaymentStatus("PAID", undefined), "PAID");
    assert.equal(customerPaymentStatus(undefined, null), "PENDING");
  });
});

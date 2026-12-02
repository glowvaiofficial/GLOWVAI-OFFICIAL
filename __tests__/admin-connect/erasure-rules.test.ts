import { test } from "node:test";
import assert from "node:assert/strict";
import { anonymiseOrder, anonymiseTicket, buildTombstone, erasedOwner, erasureTag, isOrderInProgress } from "../../lib/shop/privacy/erasureRules";

const order = {
  userId: "uid-1234567890",
  customerName: "Asha Rao",
  customerPhone: "9876543210",
  items: [{ productId: "p1", quantity: 2, unitPrice: 500 }],
  pricing: { grandTotal: 1000 },
  payment: { method: "COD", status: "PAID" },
  status: "DELIVERED",
  shippingAddress: { recipientName: "Asha Rao", phoneNumber: "9876543210", streetAddress: "12 Road", fullAddress: "12 Road, Area", landmark: "Park", area: "Area", city: "Pune", pincode: "411001" },
};

test("order erasure strips personal fields and keeps amounts, items, status, city and pincode", () => {
  const p = anonymiseOrder(order, "uid-1234567890", 5);
  assert.equal(p.set.userId, erasedOwner("uid-1234567890"));
  assert.notEqual(p.set.userId, "uid-1234567890");
  assert.equal(p.set.customerName, "Deleted customer");
  assert.equal(p.set["shippingAddress.recipientName"], "Deleted customer");
  assert.ok(p.remove.includes("customerPhone"));
  assert.ok(p.remove.includes("shippingAddress.phoneNumber"));
  assert.ok(p.remove.includes("shippingAddress.landmark"));
  for (const keptField of ["items", "pricing", "payment", "status", "shippingAddress.city", "shippingAddress.pincode"]) {
    assert.ok(!(keptField in p.set) && !p.remove.includes(keptField), keptField);
  }
  assert.ok(!JSON.stringify(p).includes("Asha"));
});

test("only the fields that exist are listed for removal", () => {
  const p = anonymiseOrder({ status: "DELIVERED" }, "u-abcdefgh", 1);
  assert.ok(!p.remove.includes("customerPhone"));
});

test("an order is in progress until it is delivered or cancelled, and a staff overlay counts", () => {
  for (const s of ["PLACED", "PAYMENT_PENDING", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"]) assert.equal(isOrderInProgress({ status: s }, null), true, s);
  for (const s of ["DELIVERED", "CANCELLED", "VENDOR_REJECTED"]) assert.equal(isOrderInProgress({ status: s }, null), false, s);
  assert.equal(isOrderInProgress({ status: "PACKED" }, { fulfilment: "CANCELLED" }), false);
  assert.equal(isOrderInProgress({ status: "PACKED" }, { fulfilment: "DELIVERED" }), false);
});

test("ticket contact fields go, subject and history stay, owner id is replaced", () => {
  const p = anonymiseTicket({ subject: "x", customerPhone: "1", email: "a@b.c" }, "uid-1234567890");
  assert.deepEqual(p.remove.sort(), ["customerPhone", "email"]);
  assert.equal(p.set.customerId, erasedOwner("uid-1234567890"));
});

test("the tombstone holds a one-way tag, counts and the actor, never the uid", () => {
  const t = buildTombstone({ uid: "uid-1234567890", requestId: "DEL-1", actor: "Support", now: 9, counts: { a: 1 }, authUserDeleted: true });
  assert.equal(t.uidTag, erasureTag("uid-1234567890"));
  assert.equal(t.uidTag.length, 32);
  assert.ok(!JSON.stringify(t).includes("uid-1234567890"));
  assert.equal(erasureTag("a-b-c-d-e-f"), erasureTag("a-b-c-d-e-f"));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDeliveryInstructions, parseOrderRequest } from "../../lib/shop/orderRequest";
import { deliveryDetailsView } from "../../lib/rider/rules";

test("the note is plain one-line text of at most 200 characters", () => {
  assert.equal(cleanDeliveryInstructions("  Leave at the gate,\n call when nearby  "), "Leave at the gate, call when nearby");
  assert.equal(cleanDeliveryInstructions("<b>Ring</b> twice <script>x</script>"), "Ring twice x");
  assert.equal(cleanDeliveryInstructions("a".repeat(500)).length, 200);
  assert.equal(cleanDeliveryInstructions(undefined), "");
  assert.equal(cleanDeliveryInstructions(42), "");
});

test("an order request carries the cleaned note, and a missing note is an empty string", () => {
  const base = {
    paymentMethod: "COD",
    items: [{ productId: "p1", quantity: 1 }],
    address: { name: "Asha", phone: "9876543210", fullAddress: "12 Main Road, Vizag", city: "Visakhapatnam", pincode: "530017" },
  };
  const withNote = parseOrderRequest({ ...base, deliveryInstructions: " Leave at gate " }, { onlineAvailable: true });
  assert.ok(withNote.ok);
  if (withNote.ok) assert.equal(withNote.value.deliveryInstructions, "Leave at gate");
  const without = parseOrderRequest(base, { onlineAvailable: true });
  assert.ok(without.ok);
  if (without.ok) assert.equal(without.value.deliveryInstructions, "");
});

test("the delivery partner sees the note on the order, and never a missing field as 'undefined'", () => {
  assert.equal(deliveryDetailsView({ orderId: "GV-1", status: "OUT_FOR_DELIVERY", deliveryInstructions: "Leave at gate" }).deliveryInstructions, "Leave at gate");
  assert.equal(deliveryDetailsView({ orderId: "GV-1", status: "OUT_FOR_DELIVERY" }).deliveryInstructions, "");
});

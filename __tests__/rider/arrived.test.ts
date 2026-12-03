import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { planDeliveryAction, type Doc } from "../../lib/rider/rules";
import { deriveStage, deliveryCodeResponse } from "../../lib/shop/tracking";

const order = (over: Doc = {}): Doc => ({ status: "OUT_FOR_DELIVERY", deliveryPartnerId: "p1", ...over });

describe("arrival at the drop point", () => {
  test("only the assigned partner of an order that is out for delivery may mark arrival", () => {
    assert.equal(planDeliveryAction(order(), null, "p1").ok, true);
    assert.equal(planDeliveryAction(order(), null, "p2").ok, false);
    assert.equal(planDeliveryAction(order({ status: "PACKED" }), null, "p1").ok, false);
    assert.equal(planDeliveryAction(order(), { fulfilment: "CANCELLED" }, "p1").ok, false);
  });
  test("the customer reaches stage 8 and may see the code only after arrival", () => {
    const base = { status: "OUT_FOR_DELIVERY", pickingAt: null, rider: null, customer: null };
    const before = deriveStage({ ...base, riderArrived: false });
    const after = deriveStage({ ...base, riderArrived: true });
    assert.notEqual(before.stage, 8);
    assert.equal(after.stage, 8);
    assert.deepEqual(deliveryCodeResponse(before.stage, "1234"), { available: false });
    assert.equal(deliveryCodeResponse(after.stage, "1234").available, true);
  });
});

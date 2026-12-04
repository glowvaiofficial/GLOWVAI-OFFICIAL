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

import { customerPoint, itemsList, deliveryDetailsView } from "../../lib/rider/rules";
import { EVENT_TYPE, eventsForOrder } from "../../lib/shop/orderEventRules";
import { renderNotification } from "../../lib/shop/notifications/templates";

describe("guided delivery: depart, coordinates and items", () => {
  test("departing follows the same rule as arriving: assigned partner, out for delivery, not cancelled", () => {
    assert.equal(planDeliveryAction(order(), null, "p1").ok, true);
    assert.equal(planDeliveryAction(order({ status: "READY_FOR_PICKUP" }), null, "p1").ok, false);
    assert.equal(planDeliveryAction(order(), null, "other").ok, false);
  });
  test("the customer is told once per event with the agreed copy", () => {
    assert.equal(EVENT_TYPE.departed, "rider_on_the_way");
    assert.equal(renderNotification("rider_on_the_way")?.title, "Your rider is on the way");
    assert.match(renderNotification("tracking_arrived")?.body ?? "", /come outside/i);
    const now = Date.now();
    const evs = eventsForOrder({ status: "OUT_FOR_DELIVERY", updatedAt: now, riderDepartedAt: now, riderArrivedAt: now }, null, now);
    assert.ok(evs.includes("departed") && evs.includes("arrived"));
    assert.ok(!eventsForOrder({ status: "OUT_FOR_DELIVERY", updatedAt: now }, null, now).includes("departed"));
  });
  test("the customer pin is exposed only while out for delivery, rounded to 5 decimals", () => {
    const o = { status: "OUT_FOR_DELIVERY", customerLocation: { lat: 16.506212345, lng: 80.648099999 } };
    assert.deepEqual(customerPoint(o), { lat: 16.50621, lng: 80.6481 });
    assert.equal(customerPoint({ ...o, status: "READY_FOR_PICKUP" }), null);
    assert.equal(customerPoint({ status: "OUT_FOR_DELIVERY" }), null);
    assert.equal(customerPoint({ status: "OUT_FOR_DELIVERY", customerLocation: { lat: 999, lng: 1 } }), null);
  });
  test("the item list has names and quantities, and the details carry the step flags", () => {
    const o = { status: "OUT_FOR_DELIVERY", items: [{ productName: "Serum", quantity: 2 }, { title: "Mask", quantity: 1 }, { productName: "x", quantity: 0 }], riderDepartedAt: 5 };
    assert.deepEqual(itemsList(o), [{ name: "Serum", quantity: 2 }, { name: "Mask", quantity: 1 }]);
    const v = deliveryDetailsView(o);
    assert.equal(v.departed, true);
    assert.equal(v.arrived, false);
    assert.equal(v.items.length, 2);
  });
});

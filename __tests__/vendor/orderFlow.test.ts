import { test } from "node:test";
import assert from "node:assert/strict";
import { PACK_MINUTES, dispatchStateOf, distanceKm, stageTimesOf, storePointOf } from "../../lib/vendor/orderFlow";
import { toVendorOrder } from "../../lib/vendor/orders";

const T = 1_700_000_000_000;
const base = {
  orderId: "GV-1",
  status: "PLACED",
  createdAt: T,
  updatedAt: T,
  customerName: "Asha Rao",
  customerPhone: "+919876543210",
  customerEmail: "asha@example.com",
  userId: "u1",
  shippingAddress: { recipientName: "Asha Rao", phoneNumber: "9876543210", line1: "12 Secret Street", landmark: "Opp temple", area: "Indiranagar", city: "Bengaluru", pincode: "560038" },
  customerLocation: { lat: 12.9784, lng: 77.6408 },
  payment: { method: "ONLINE", status: "PAID", razorpayPaymentId: "pay_secret" },
  items: [{ productId: "p1", productName: "Serum", brand: "B", quantity: 2, unitPrice: 500, imageUrl: "https://x/y.png" }],
};
const mine = { ...base, vendorUid: "v1", vendorStatus: "ACCEPTED", status: "VENDOR_ACCEPTED", vendorAcceptedAt: T + 60_000 };

test("dispatch state mapping", () => {
  assert.equal(dispatchStateOf(mine, "VENDOR_ACCEPTED", false), "NOT_STARTED");
  assert.equal(dispatchStateOf({}, "PACKED", false), "NOT_STARTED");
  assert.equal(dispatchStateOf({ dispatch: { rider: { wave: 1 } } }, "READY_FOR_PICKUP", false), "FINDING_RIDER");
  assert.equal(dispatchStateOf({ dispatch: { rider: { exhausted: true } } }, "READY_FOR_PICKUP", false), "EXHAUSTED");
  assert.equal(dispatchStateOf({ deliveryPartnerId: "r1" }, "READY_FOR_PICKUP", false), "RIDER_ASSIGNED");
  assert.equal(dispatchStateOf({ dispatch: { rider: { acceptedBy: "r1" } } }, "READY_FOR_PICKUP", false), "RIDER_ASSIGNED");
  assert.equal(dispatchStateOf({ deliveryPartnerId: "r1", riderAtStoreAt: T }, "READY_FOR_PICKUP", false), "RIDER_AT_STORE");
  assert.equal(dispatchStateOf({ deliveryPartnerId: "r1" }, "OUT_FOR_DELIVERY", false), "PICKED_UP");
  assert.equal(dispatchStateOf({ deliveryPartnerId: "r1" }, "DELIVERED", false), "PICKED_UP");
  assert.equal(dispatchStateOf({ deliveryPartnerId: "r1" }, "READY_FOR_PICKUP", true), "NOT_STARTED");
});

test("stage times come from the order fields and events", () => {
  const o = { ...mine, vendorPackedAt: T + 2, vendorReadyAt: T + 3, assignedAt: T + 4, deliveryPartnerId: "r1", outForDeliveryAt: T + 5, deliveredAt: T + 6 };
  assert.deepEqual(stageTimesOf(o, false), { placedAt: T, acceptedAt: T + 60_000, packedAt: T + 2, readyAt: T + 3, riderAssignedAt: T + 4, pickedUpAt: T + 5, deliveredAt: T + 6, cancelledAt: null });
  const c = stageTimesOf({ ...base, events: [{ at: T + 9, event: "Order cancelled by the customer" }, { at: T + 1, event: "Placed" }] }, true);
  assert.equal(c.cancelledAt, T + 9);
  assert.equal(stageTimesOf(base, false).riderAssignedAt, null);
});

test("distance is straight-line, one decimal, only with both points", () => {
  const store = storePointOf({ coordinates: { latitude: 12.9716, longitude: 77.5946 } }, null);
  assert.ok(store);
  const km = distanceKm(store, { lat: 12.9784, lng: 77.6408 });
  assert.equal(km, 5.1);
  assert.equal(toVendorOrder(base, { uid: "v1", isOffer: true, context: { store } }).distanceKm, 5.1);
  assert.equal(toVendorOrder(base, { uid: "v1", isOffer: true }).distanceKm, null);
  assert.equal(toVendorOrder({ ...base, customerLocation: undefined }, { uid: "v1", isOffer: true, context: { store } }).distanceKm, null);
});

test("sla, earnings and payment", () => {
  const v = toVendorOrder(mine, { uid: "v1", isOffer: false, context: { commissionPct: 10 } });
  assert.equal(v.sla.packMinutes, PACK_MINUTES);
  assert.equal(v.sla.packBy, T + 60_000 + 10 * 60_000);
  assert.deepEqual(v.earnings, { orderValue: 1000, commissionPct: 10, net: 900 });
  assert.equal(v.paymentMethod, "ONLINE");
  assert.deepEqual(toVendorOrder(mine, { uid: "v1", isOffer: false }).earnings, { orderValue: 1000, commissionPct: null, net: null });
  assert.equal(toVendorOrder({ ...mine, payment: { method: "COD" } }, { uid: "v1", isOffer: false }).paymentMethod, "COD");
  assert.equal(toVendorOrder(base, { uid: "v1", isOffer: true }).sla.packBy, null);
});

test("customer block: area fallback, first name only after accept", () => {
  assert.deepEqual(toVendorOrder(base, { uid: "v1", isOffer: true }).customer, { firstName: null, area: "Indiranagar", pincode: "560038" });
  assert.equal(toVendorOrder({ ...base, shippingAddress: { city: "Mysuru", pincode: "570001" } }, { uid: "v1", isOffer: true }).customer.area, "Mysuru");
  assert.equal(toVendorOrder(mine, { uid: "v1", isOffer: false }).customer.firstName, "Asha");
});

test("rider: first name and vehicle only", () => {
  const o = { ...mine, status: "READY_FOR_PICKUP", deliveryPartnerId: "r1", deliveryPartnerName: "Ravi Kumar", deliveryPartnerPhone: "+911234567890" };
  const v = toVendorOrder(o, { uid: "v1", isOffer: false, context: { riderVehicle: "Bike" } });
  assert.deepEqual(v.rider, { firstName: "Ravi", vehicle: "Bike" });
  assert.equal(v.dispatch.state, "RIDER_ASSIGNED");
  assert.equal(toVendorOrder(mine, { uid: "v1", isOffer: false }).rider, null);
});

test("no PII leaks and the key set is pinned", () => {
  const o = { ...mine, status: "READY_FOR_PICKUP", deliveryPartnerId: "r1", deliveryPartnerName: "Ravi Kumar 9999999999" };
  const json = JSON.stringify(toVendorOrder(o, { uid: "v1", isOffer: false, context: { riderVehicle: "Bike", commissionPct: 5 } }));
  for (const secret of ["9876543210", "asha@example.com", "Secret Street", "Opp temple", "pay_secret", "u1\"", "12.9784", "77.6408", "9999999999", "Kumar"]) {
    assert.ok(!json.includes(secret), `leaked ${secret}`);
  }
  const keys = Object.keys(toVendorOrder(mine, { uid: "v1", isOffer: false })).sort();
  assert.deepEqual(keys, [
    "acceptedAt", "cancelled", "customer", "customerFirstName", "dispatch", "distanceKm", "earnings", "isOffer", "itemCount", "items", "itemsValue", "orderId",
    "paymentMethod", "pickup", "placedAt", "reference", "rider", "sla", "stageTimes", "status", "substitutionPreference", "timeline", "updatedAt", "vendorStatus",
  ]);
});

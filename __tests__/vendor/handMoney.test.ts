import { test } from "node:test";
import assert from "node:assert/strict";
import { computeVendorLedger } from "../../lib/vendor/money";
import { activityId, profileActivity } from "../../lib/vendor/activityRules";

test("an amount entered by the team comes off the store balance, a cancelled one does not", () => {
  const orders = [{ orderId: "A", vendorUid: "u", status: "DELIVERED", deliveredAt: 1000, items: [{ productId: "p", title: "x", quantity: 1, price: 15000, unitPrice: 15000 }] }];
  const hand = [
    { id: "1", vendorId: "VAPP-u", kind: "GLOWVAI_SHARE", amount: 5000, at: 2000, reference: "CASH-1" },
    { id: "2", vendorId: "VAPP-u", kind: "PAID_TO_STORE", amount: 4000, at: 3000, reference: "UTR-1" },
    { id: "3", vendorId: "VAPP-u", kind: "PAID_TO_STORE", amount: 900, at: 3500, cancelledAt: 3600 },
  ];
  const r = computeVendorLedger({ uid: "u", vendorId: "VAPP-u", orders, settlements: [], payouts: [], hand, from: 0, to: 9000, cursor: 0, limit: 50 });
  assert.equal(r.closingBalance, 6000);
  assert.equal(r.totals.paidOut, 4000);
  assert.equal(r.totals.commission, 5000);
});

test("a moved store pin is recorded with the old and the new place; the same pin is not", () => {
  const before = { coordinates: { latitude: 17.7, longitude: 83.3 } };
  assert.deepEqual(profileActivity(before, { coordinates: { latitude: 17.8, longitude: 83.3 } }), [{ kind: "LOCATION", from: "17.70000, 83.30000", to: "17.80000, 83.30000" }]);
  assert.deepEqual(profileActivity(before, { coordinates: { latitude: 17.7, longitude: 83.3 } }), []);
  assert.ok(activityId("VAPP-u", 2000, "HOURS") < activityId("VAPP-u", 1000, "HOURS"));
});

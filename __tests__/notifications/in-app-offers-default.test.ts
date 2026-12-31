import { test } from "node:test";
import assert from "node:assert/strict";
import { inAppOffersOn, prefsFrom } from "../../lib/shop/notifications/policy";

test("in-app offers show unless the customer switched offers off", () => {
  assert.equal(inAppOffersOn(undefined), true);
  assert.equal(inAppOffersOn(null), true);
  assert.equal(inAppOffersOn({}), true);
  assert.equal(inAppOffersOn({ offers: "no" }), true);
  assert.equal(inAppOffersOn({ offers: true }), true);
  assert.equal(inAppOffersOn({ offers: false }), false);
});

test("pushes default to offers on too: the permission is the one of the phone", () => {
  assert.equal(prefsFrom(undefined).offers, true);
});

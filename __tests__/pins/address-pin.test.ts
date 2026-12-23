import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { applyAddressOp, parseCoordinates, validateAddressFields, type StoredAddress } from "../../lib/shop/addressRules";
import { customerPinOf } from "../../lib/shop/orderCore";

const base = { label: "Home", recipientName: "Asha", phone: "9876543210", fullAddress: "12 MG Road, Labbipet", city: "Vijayawada", pincode: "520010", landmark: "" };

describe("address coordinates", () => {
  test("a pin inside India is kept and rounded to 6 decimals", () => {
    const c = parseCoordinates({ latitude: 16.50621234567, longitude: 80.64801234567 });
    assert.deepEqual(c, { latitude: 16.506212, longitude: 80.648012 });
  });
  test("outside India, strings and NaN are refused", () => {
    assert.equal(parseCoordinates({ latitude: 51.5, longitude: -0.12 }), null);
    assert.equal(parseCoordinates({ latitude: "16.5", longitude: "80.6" }), null);
    assert.equal(parseCoordinates({ latitude: NaN, longitude: 80 }), null);
    assert.equal(parseCoordinates(null), null);
  });
  test("a bad pin fails validation; no pin stays valid (old addresses)", () => {
    const bad = validateAddressFields({ ...base, coordinates: { latitude: 0, longitude: 0 } });
    assert.equal(bad.ok, false);
    const none = validateAddressFields(base);
    assert.ok(none.ok && none.value.coordinates === undefined && !("coordinates" in none.value));
  });
  test("an edit without coordinates keeps the stored pin; null removes it", () => {
    const stored = { ...base, id: "adr_0123456789abcdef", isDefault: true, createdAt: 1, updatedAt: 1, coordinates: { latitude: 16.5, longitude: 80.6 } } as StoredAddress;
    const keep = applyAddressOp([stored], { kind: "update", id: stored.id, input: { landmark: "Near park" } }, 2, "adr_x");
    assert.ok(keep.ok && keep.addresses[0].coordinates?.latitude === 16.5);
    const clear = applyAddressOp([stored], { kind: "update", id: stored.id, input: { coordinates: null } }, 2, "adr_x");
    assert.ok(clear.ok && clear.addresses[0].coordinates === undefined);
  });
  test("create stores the pin with the address", () => {
    const r = applyAddressOp([], { kind: "create", input: { ...base, coordinates: { latitude: 16.5, longitude: 80.6000009 } } }, 1, "adr_0123456789abcdef");
    assert.ok(r.ok && r.addresses[0].coordinates?.longitude === 80.600001);
  });
});

describe("order customerLocation", () => {
  test("the saved address pin wins over a client point and is rounded to 6 decimals", () => {
    assert.deepEqual(customerPinOf({ lat: 16.5000004, lng: 80.6 }, { lat: 1, lng: 2 }), { lat: 16.5, lng: 80.6 });
  });
  test("an address without a pin falls back to the client point, else none", () => {
    assert.deepEqual(customerPinOf(null, { lat: 16.5, lng: 80.6 }), { lat: 16.5, lng: 80.6 });
    assert.equal(customerPinOf(null, undefined), null);
  });
});

import { readFileSync } from "node:fs";
import { parseProfilePatch } from "../../lib/vendor/profile-edit";

describe("vendor store location patch", () => {
  const STORE = "520010";
  test("a pin inside India is accepted and rounded", () => {
    const r = parseProfilePatch({ coordinates: { latitude: 16.5062123456, longitude: 80.6480123456 } }, STORE);
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value.coordinates, { latitude: 16.506212, longitude: 80.648012 });
  });
  test("outside India, strings, extra keys and NaN are refused", () => {
    assert.equal(parseProfilePatch({ coordinates: { latitude: 40, longitude: 80 } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ coordinates: { latitude: "16.5", longitude: "80.6" } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ coordinates: { latitude: 16.5, longitude: 80.6, x: 1 } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ coordinates: { latitude: NaN, longitude: 80 } }, STORE).ok, false);
    assert.equal(parseProfilePatch({ coordinates: null }, STORE).ok, false);
  });
});

describe("pickup code on the vendor site", () => {
  test("ready orders show the code with a Copy button on the order detail, and the Packed list leads to it", () => {
    const extras = readFileSync("components/vendor-web/ops/OrderExtras.tsx", "utf8");
    assert.match(extras, /Copy pickup code/);
    assert.match(readFileSync("components/vendor-web/ops/OrdersScreen.tsx", "utf8"), /state === "READY"[\s\S]*Show pickup code/);
    for (const f of ["PackScreen", "ReadyPickupScreen"]) assert.match(readFileSync(`components/vendor-web/ops/${f}.tsx`, "utf8"), /<PickupCodeCard /, f);
  });
  test("the code is read only through the vendor's own-order route, never logged", () => {
    const route = readFileSync("app/api/vendor/orders/[orderId]/pickup/route.ts", "utf8");
    assert.match(route, /isMine\(order, me\.uid\)/);
    assert.doesNotMatch(route, /console\./);
  });
});

import { vendorLocation } from "../../lib/shop/tracking";
describe("store pin read by tracking", () => {
  test("the team's overlay pin wins over the vendor's; none gives null", () => {
    const app = { coordinates: { latitude: 16.5, longitude: 80.6 } };
    assert.deepEqual(vendorLocation(app, { coordinates: { latitude: 16.6, longitude: 80.7 } }), { lat: 16.6, lng: 80.7 });
    assert.deepEqual(vendorLocation(app, null), { lat: 16.5, lng: 80.6 });
    assert.equal(vendorLocation({}, null), null);
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { effectiveProfile } from "../../lib/shop/profileOverlay";

const user = { name: "Before Name", email: "old@example.com", address: { fullAddress: "12 Old Road, Area", city: "Pune", pincode: "411001", landmark: "Near park" } };

test("no overlay: the stored profile is returned unchanged", () => {
  const p = effectiveProfile(user, undefined);
  assert.equal(p.name, "Before Name");
  assert.equal(p.email, "old@example.com");
  assert.deepEqual(p.address, user.address);
});

test("staff corrections of name, email, city and address win over the stored profile", () => {
  const p = effectiveProfile(user, { name: " Corrected Name ", email: "new@example.com", city: "Mumbai", address: "5 New Street" });
  assert.equal(p.name, "Corrected Name");
  assert.equal(p.email, "new@example.com");
  assert.deepEqual(p.address, { fullAddress: "5 New Street", city: "Mumbai", pincode: "411001", landmark: "Near park" });
});

test("a bad overlay value is ignored; an emptied email is a real correction", () => {
  const p = effectiveProfile(user, { name: "x", email: "not-an-email", city: 5 });
  assert.equal(p.name, "Before Name");
  assert.equal(p.email, "old@example.com");
  assert.equal(effectiveProfile(user, { email: "" }).email, "");
});

test("a correction works when the customer has no stored address, or a text address", () => {
  assert.deepEqual(effectiveProfile({}, { city: "Delhi" }).address, { fullAddress: "", city: "Delhi", pincode: "", landmark: "" });
  assert.equal(effectiveProfile({ address: "1 Text Road" }, {}).address?.fullAddress, "1 Text Road");
  assert.equal(effectiveProfile({}, {}).address, null);
});

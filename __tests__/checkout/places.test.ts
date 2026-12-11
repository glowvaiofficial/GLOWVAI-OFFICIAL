import { test } from "node:test";
import assert from "node:assert/strict";
import { placeFromGoogle, placesFromGoogle, plausibleName, plausiblePhone, pinMatchesPincode, inIndia } from "../../lib/shop/places/rules";
import { validateAddressFields } from "../../lib/shop/addressRules";

const google = {
  formatted_address: "MIG-II-145, near Little Angels School, MVP Sector 3, Visakhapatnam, Andhra Pradesh 530017, India",
  geometry: { location: { lat: 17.74304, lng: 83.3336 } },
  address_components: [
    { long_name: "MIG-II-145", types: ["premise"] },
    { long_name: "Little Angels School", types: ["establishment", "landmark"] },
    { long_name: "MVP Sector 3", types: ["neighborhood", "political"] },
    { long_name: "MVP Colony", types: ["political", "sublocality"] },
    { long_name: "Visakhapatnam", types: ["locality", "political"] },
    { long_name: "Andhra Pradesh", types: ["administrative_area_level_1", "political"] },
    { long_name: "530017", types: ["postal_code"] },
  ],
};

test("a Google result becomes the address form fields: street, area, landmark, city, pincode and the pin", () => {
  const p = placeFromGoogle(google)!;
  assert.equal(p.line1, "MIG-II-145");
  assert.equal(p.area, "MVP Sector 3");
  assert.equal(p.landmark, "Little Angels School");
  assert.equal(p.city, "Visakhapatnam");
  assert.equal(p.state, "Andhra Pradesh");
  assert.equal(p.pincode, "530017");
  assert.deepEqual([p.lat, p.lng], [17.74304, 83.3336]);
});

test("results outside India, without a point, or with a broken shape are dropped, never thrown", () => {
  assert.equal(placeFromGoogle({ geometry: { location: { lat: 51.5, lng: -0.12 } }, address_components: [] }), null);
  assert.equal(placeFromGoogle({}), null);
  assert.equal(placeFromGoogle(null), null);
  assert.equal(placesFromGoogle({ results: [google, {}, null] }).length, 1);
  assert.equal(placesFromGoogle({}).length, 0);
  assert.equal(inIndia(17.7, 83.3), true);
});

test("a pincode that is not six digits is left empty so the person types it", () => {
  const odd = { ...google, address_components: [{ long_name: "53001", types: ["postal_code"] }] };
  assert.equal(placeFromGoogle(odd)!.pincode, "");
});

test("names need real letters; phones cannot be obvious fakes", () => {
  assert.equal(plausibleName("Asha K"), true);
  assert.equal(plausibleName("Anne-Marie O'Neil"), true);
  assert.equal(plausibleName("12345"), false);
  assert.equal(plausibleName("--"), false);
  assert.equal(plausibleName("a"), false);
  assert.equal(plausiblePhone("9441782469"), true);
  assert.equal(plausiblePhone("9999999999"), false);
  assert.equal(plausiblePhone("9999999990"), false);
  assert.equal(plausiblePhone("9000000000"), false);
  assert.equal(plausiblePhone("9876543210"), true);
  assert.equal(plausiblePhone("5123456789"), false);
});

test("a pin must sit in the typed pincode; an unavailable lookup lets the address through unchecked", () => {
  assert.deepEqual(pinMatchesPincode("530017", "530017"), { ok: true, checked: true });
  assert.deepEqual(pinMatchesPincode(null, "530017"), { ok: true, checked: false });
  const bad = pinMatchesPincode("530017", "532127");
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.error, /530017.*532127/);
});

test("saving an address needs the receiver's real name and phone", () => {
  const ok = { label: "Home", recipientName: "Asha K", phone: "9441782469", fullAddress: "MIG-II-145, MVP Sector 3", city: "Visakhapatnam", pincode: "530017", landmark: "" };
  assert.equal(validateAddressFields(ok).ok, true);
  assert.equal(validateAddressFields({ ...ok, recipientName: "" }).ok, false);
  assert.equal(validateAddressFields({ ...ok, recipientName: "1234" }).ok, false);
  assert.equal(validateAddressFields({ ...ok, phone: "" }).ok, false);
  assert.equal(validateAddressFields({ ...ok, phone: "9999999999" }).ok, false);
});

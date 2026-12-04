import { test } from "node:test";
import assert from "node:assert/strict";
import { checkVendorToken, phoneOf } from "../../lib/vendor/identityRules";
import { vendorClientOf } from "../../lib/vendor/clientSource";

const claims = (c: Record<string, unknown>) => ({ uid: "u1", ...c }) as Parameters<typeof checkVendorToken>[0];

test("email + password with a verified email is a vendor", () => {
  const r = checkVendorToken(claims({ email: "A@B.in", email_verified: true, firebase: { sign_in_provider: "password" } }));
  assert.deepEqual(r, { ok: true, uid: "u1", email: "a@b.in", emailVerified: true, phone: "", verified: true });
});

test("email + password with an unverified email is not verified yet", () => {
  const r = checkVendorToken(claims({ email: "a@b.in", email_verified: false, firebase: { sign_in_provider: "password" } }));
  assert.ok(r.ok && !r.verified);
});

test("a phone-only account is a vendor with no email, verified by the SMS code", () => {
  const r = checkVendorToken(claims({ phone_number: "+919876543210", firebase: { sign_in_provider: "phone" } }));
  assert.deepEqual(r, { ok: true, uid: "u1", email: "", emailVerified: false, phone: "+919876543210", verified: true });
});

test("the shop's own SMS sign-in (custom token) counts, by phone claim or by the otpPhone claim", () => {
  assert.ok(checkVendorToken(claims({ phone_number: "+919876543210", firebase: { sign_in_provider: "custom" } })).ok);
  const r = checkVendorToken(claims({ otpPhone: "+919876543210", otpVia: "httpsms", firebase: { sign_in_provider: "custom" } }));
  assert.ok(r.ok && r.phone === "+919876543210");
});

test("a password account that also has a linked phone is verified through the phone", () => {
  const r = checkVendorToken(claims({ email: "a@b.in", email_verified: false, phone_number: "+919876543210", firebase: { sign_in_provider: "password" } }));
  assert.ok(r.ok && r.verified && !r.emailVerified);
});

test("anonymous, google and custom tokens without a phone are refused", () => {
  assert.equal(checkVendorToken(claims({ firebase: { sign_in_provider: "anonymous" } })).ok, false);
  assert.equal(checkVendorToken(claims({ email: "a@b.in", email_verified: true, firebase: { sign_in_provider: "google.com" } })).ok, false);
  assert.equal(checkVendorToken(claims({ firebase: { sign_in_provider: "custom" } })).ok, false);
  assert.equal(checkVendorToken(claims({ otpPhone: "+919876543210", firebase: { sign_in_provider: "custom" } })).ok, false, "otpPhone only counts with otpVia");
});

test("a malformed phone claim is ignored", () => {
  assert.equal(phoneOf(claims({ phone_number: "12345", firebase: { sign_in_provider: "phone" } })), "");
});

test("X-Glowvai-Client says which client called", () => {
  const h = (v: string | null) => ({ get: () => v });
  assert.equal(vendorClientOf(h("vendor-app")), "vendor_app");
  assert.equal(vendorClientOf(h(" Vendor-App ")), "vendor_app");
  assert.equal(vendorClientOf(h("app")), "vendor_web", "the customer app label is not a vendor label");
  assert.equal(vendorClientOf(h(null)), "vendor_web");
});

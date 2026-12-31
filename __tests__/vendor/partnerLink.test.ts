import { test } from "node:test";
import assert from "node:assert/strict";
import { checkVendorToken } from "../../lib/vendor/identityRules";
import { decideLink, decideSession, numberTaken, pickRegisteredAccount, linkDocId, maskEmail, partnerRole } from "../../lib/partnerLink/rules";

const claims = (c: Record<string, unknown>) => ({ uid: "u1", ...c }) as Parameters<typeof checkVendorToken>[0];

test("a custom token with linkedVia phone is the linked account, verified, with or without an email claim", () => {
  const withEmail = checkVendorToken(claims({ email: "A@B.in", linkedVia: "phone", firebase: { sign_in_provider: "custom" } }));
  assert.deepEqual(withEmail, { ok: true, uid: "u1", email: "a@b.in", emailVerified: false, phone: "", verified: true });
  const noEmail = checkVendorToken(claims({ linkedVia: "phone", firebase: { sign_in_provider: "custom" } }));
  assert.deepEqual(noEmail, { ok: true, uid: "u1", email: "", emailVerified: false, phone: "", verified: true });
});

test("a custom token without the linkedVia claim is still refused", () => {
  assert.equal(checkVendorToken(claims({ email: "a@b.in", firebase: { sign_in_provider: "custom" } })).ok, false);
  assert.equal(checkVendorToken(claims({ email: "a@b.in", linkedVia: "other", firebase: { sign_in_provider: "custom" } })).ok, false);
});

test("linkedVia on a non-custom token does nothing", () => {
  assert.equal(checkVendorToken(claims({ email: "a@b.in", linkedVia: "phone", firebase: { sign_in_provider: "google.com" } })).ok, false);
});

test("roles: only vendor and rider", () => {
  assert.equal(partnerRole("vendor"), "vendor");
  assert.equal(partnerRole("rider"), "rider");
  assert.equal(partnerRole("admin"), null);
  assert.equal(partnerRole(undefined), null);
});

test("link document ids differ by role and number and hold no phone number", () => {
  const a = linkDocId("vendor", "+919876543210");
  assert.notEqual(a, linkDocId("rider", "+919876543210"));
  assert.notEqual(a, linkDocId("vendor", "+919876543211"));
  assert.equal(a, linkDocId("vendor", "+919876543210"));
  assert.ok(!a.includes("9876543210"));
});

test("linking: free number links, same account is a no-op, another account is refused", () => {
  assert.deepEqual(decideLink(undefined, "u1"), { kind: "link" });
  assert.deepEqual(decideLink("u1", "u1"), { kind: "already" });
  assert.deepEqual(decideLink("u2", "u1"), { kind: "taken" });
});

test("after a phone sign-in the app switches to the linked email account, never to itself", () => {
  assert.deepEqual(decideSession(undefined, "p1"), { kind: "stay" });
  assert.deepEqual(decideSession("p1", "p1"), { kind: "stay" });
  assert.deepEqual(decideSession("e1", "p1"), { kind: "switch", partnerUid: "e1" });
});

test("the masked email keeps one letter and the domain", () => {
  assert.equal(maskEmail("zerina@gmail.com"), "z•••@gmail.com");
  assert.equal(maskEmail("broken"), "");
});

test("a proven number opens the one approved account it was registered with", () => {
  assert.equal(pickRegisteredAccount([{ uid: "a", approved: true }]), "a");
  assert.equal(pickRegisteredAccount([{ uid: "a", approved: false }]), null);
  assert.equal(pickRegisteredAccount([{ uid: "a", approved: true }, { uid: "b", approved: true }]), null);
  assert.equal(pickRegisteredAccount([]), null);
});

test("one number, one partner account", () => {
  const o = { uid: "a", approved: false, rejected: false, draft: false };
  assert.equal(numberTaken([], false), false);
  assert.equal(numberTaken([{ ...o, approved: true }], true), true);
  assert.equal(numberTaken([o], false), true);
  assert.equal(numberTaken([o], true), false);
  assert.equal(numberTaken([{ ...o, rejected: true }], false), false);
});

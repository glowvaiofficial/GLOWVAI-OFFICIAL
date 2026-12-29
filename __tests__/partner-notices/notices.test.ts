// What staff decide reaches the store, the rider and the customer: fixed messages, answers and reasons.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { parsePartnerNotice, partnerNoticeId, RIDER_NOTICE, VENDOR_NOTICE } from "../../lib/shop/partnerNotice";
import { decideVendorReply } from "../../lib/vendor/supportReply";
import { parseRequestAnswer, planRequestAnswer, toRequestView } from "../../lib/vendor/productRequests";
import { vendorStateOf } from "../../lib/vendor/state";
import { riderStateOf } from "../../lib/rider/state";
import { customerReturnView } from "../../lib/shop/returns";
import { claimView } from "../../lib/shop/beautyProtection";
import { notifyClaimId, parseInternalNotify } from "../../lib/shop/internalNotify";

describe("partner notices", () => {
  const ok = { role: "vendor", id: "uid1", type: "support_reply", key: "TKT-1_2" };
  test("only a known role, message, id and key are taken; the words are never the caller's", () => {
    const r = parsePartnerNotice({ ...ok, title: "Pay now" });
    assert.ok(r.ok && r.value.text === VENDOR_NOTICE.support_reply && !("title" in r.value));
    for (const bad of [null, {}, { ...ok, role: "customer" }, { ...ok, id: "a/b" }, { ...ok, type: "issue_resolved" }, { ...ok, type: "constructor" }, { ...ok, key: "" }, { ...ok, key: "x".repeat(200) }]) assert.equal(parsePartnerNotice(bad).ok, false);
    assert.ok(parsePartnerNotice({ ...ok, role: "rider", type: "issue_resolved" }).ok);
  });
  test("one event has one id; the next event another", () => {
    const a = { role: "vendor" as const, id: "u", type: "support_reply", key: "1" };
    assert.equal(partnerNoticeId(a), partnerNoticeId({ ...a }));
    assert.notEqual(partnerNoticeId(a), partnerNoticeId({ ...a, key: "2" }));
  });
  test("no text holds a number, a link or a promise of money", () => {
    for (const t of [...Object.values(VENDOR_NOTICE), ...Object.values(RIDER_NOTICE)]) assert.doesNotMatch(`${t.title} ${t.body}`, /\d|http|₹/);
  });
});

describe("a store replies on its ticket", () => {
  const ticket = { id: "TKT-1", vendorId: "VAPP-a", customerId: null, status: "WAITING_CUSTOMER", messages: [{ kind: "STAFF", text: "Which order?" }] };
  test("the reply is added and the ticket is open again", () => {
    const r = decideVendorReply(ticket, "VAPP-a", "GV-1", "2026-12-29T10:00:00.000Z");
    assert.ok(r.ok && r.status === "OPEN" && r.messages.length === 2 && r.message.actor === "Store");
  });
  test("not on another store's ticket, a customer's ticket or a closed one", () => {
    assert.deepEqual(decideVendorReply(ticket, "VAPP-b", "x", "t"), { ok: false, reason: "missing" });
    assert.deepEqual(decideVendorReply({ ...ticket, customerId: "c1" }, "VAPP-a", "x", "t"), { ok: false, reason: "missing" });
    assert.deepEqual(decideVendorReply(undefined, "VAPP-a", "x", "t"), { ok: false, reason: "missing" });
    assert.deepEqual(decideVendorReply({ ...ticket, status: "RESOLVED" }, "VAPP-a", "x", "t"), { ok: false, reason: "closed" });
  });
});

describe("a store answers a product request", () => {
  test("only while GlowVai waits for the answer", () => {
    const patch = planRequestAnswer({ status: "NEEDS_INFO", pictureUrls: ["https://a/1"] }, "It is 50 ml", ["https://a/2"], 9);
    assert.equal(patch?.status, "PENDING");
    assert.deepEqual(patch?.pictureUrls, ["https://a/2", "https://a/1"]);
    for (const status of ["PENDING", "APPROVED", "REJECTED"]) assert.equal(planRequestAnswer({ status }, "x", [], 9), null);
    assert.equal(toRequestView("PR-1", { ...patch }).vendorAnswer, "It is 50 ml");
  });
  test("checks the id, the words and the picture hosts", () => {
    assert.ok(parseRequestAnswer({ requestId: "PR-ABC123", answer: "It is 50 ml" }).ok);
    for (const bad of [{ requestId: "x/y", answer: "hello" }, { requestId: "PR-ABC123", answer: "a" }, { requestId: "PR-ABC123", answer: "hello", pictureUrls: ["http://evil.test/a.png"] }]) assert.equal(parseRequestAnswer(bad).ok, false);
  });
});

describe("reasons", () => {
  const history = [
    { at: 1, event: "Active → Suspended", reason: "Expired products on the shelf" },
    { at: 2, event: "Profile updated", reason: "internal: owner called" },
  ];
  test("a suspended store reads the reason of the suspension, not a later internal note", () => {
    assert.equal(vendorStateOf({}, { applicationStatus: "APPROVED", operationalStatus: "SUSPENDED", history }).reason, "Expired products on the shelf");
    assert.equal(vendorStateOf({}, { applicationStatus: "APPROVED", operationalStatus: "PAUSED", history }).reason, undefined);
    assert.equal(vendorStateOf({}, { applicationStatus: "APPROVED", operationalStatus: "ACTIVE", history }).reason, undefined);
  });
  test("a failed KYC says why while the application is in review", () => {
    const kyc = { applicationStatus: "UNDER_REVIEW", kycStatus: "FAILED", history: [{ at: 1, event: "KYC failed", reason: "Name does not match" }, { at: 2, event: "Review note", reason: "internal" }] };
    assert.equal(vendorStateOf({}, kyc).reason, "Name does not match");
    assert.equal(riderStateOf({}, kyc).reason, "Name does not match");
    assert.equal(vendorStateOf({}, { ...kyc, kycStatus: "PENDING" }).reason, undefined);
  });
  test("a customer reads why a return was turned down, and never the staff note", () => {
    const doc = { status: "REJECTED", rejectionReason: " The seal is open ", events: [{ at: 1, status: "REJECTED", note: "suspicious" }] };
    assert.equal(customerReturnView(doc, "R1").rejectionReason, "The seal is open");
    assert.equal(customerReturnView({ ...doc, status: "APPROVED" }, "R1").rejectionReason, null);
    assert.doesNotMatch(JSON.stringify(customerReturnView(doc, "R1")), /suspicious/);
  });
  test("a protection claim shows the answer for the customer, not the reviewer's note", () => {
    assert.equal(claimView("c", { status: "REJECTED", customerNote: "The photo shows no damage", decisionNote: "x" }).answer, "The photo shows no damage");
    assert.equal(claimView("c", { decisionNote: "reviewer only" }).answer, null);
  });
});

test("each step of one return is announced; the same step once", () => {
  assert.notEqual(notifyClaimId("u", "return_update", "GV-1", "APPROVED"), notifyClaimId("u", "return_update", "GV-1", "RECEIVED"));
  assert.equal(notifyClaimId("u", "return_update", "GV-1"), notifyClaimId("u", "return_update", "GV-1", undefined));
  const b = { uid: "customer1", type: "return_update", relatedId: "GV-1" };
  assert.ok(parseInternalNotify({ ...b, step: "APPROVED" }).ok);
  assert.equal(parseInternalNotify({ ...b, step: "a b" }).ok, false);
});

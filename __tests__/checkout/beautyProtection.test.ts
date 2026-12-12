import test from "node:test";
import assert from "node:assert/strict";
import { CLAIM_TRANSITIONS, CLAIM_WINDOW_MS, claimView, cleanPhotoUrl, evaluateClaim, parseClaimBody } from "../../lib/shop/beautyProtection";

const NOW = Date.UTC(2026, 11, 12);
const order = { status: "DELIVERED", deliveredAt: NOW - 2 * 86400000, items: [{ productId: "p1", productName: "Serum", quantity: 1, unitPrice: 500 }] };
const good = { orderId: "ord_1", productId: "p1", reason: "damaged", description: "The bottle arrived cracked.", photos: ["https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg?alt=media"] };

test("parses a valid claim and ignores client-controlled fields", () => {
  const r = parseClaimBody({ ...good, userId: "evil", status: "APPROVED", fee: 99 });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.reason, "DAMAGED");
    assert.deepEqual(Object.keys(r.value).sort(), ["description", "orderId", "photos", "productId", "reason"]);
  }
});
test("rejects bad reason, short text, too many or non-https photos", () => {
  assert.equal(parseClaimBody({ ...good, reason: "REFUND" }).ok, false);
  assert.equal(parseClaimBody({ ...good, description: "bad" }).ok, false);
  assert.equal(parseClaimBody({ ...good, photos: ["http://firebasestorage.googleapis.com/a"] }).ok, false);
  assert.equal(parseClaimBody({ ...good, photos: ["https://evil.example/a.jpg"] }).ok, false);
  assert.equal(parseClaimBody({ ...good, photos: Array(4).fill(good.photos[0]) }).ok, false);
  assert.equal(parseClaimBody(null).ok, false);
  assert.equal(cleanPhotoUrl("https://user:pw@firebasestorage.googleapis.com/a"), null);
});
test("eligible inside the window, item in order, no open claim", () => {
  const v = evaluateClaim({ order, now: NOW, productId: "p1", openProductIds: new Set() });
  assert.ok(v.ok);
  if (v.ok) assert.equal(v.productName, "Serum");
});
test("refuses undelivered, expired, foreign item and duplicate open claim", () => {
  const f = (o: Record<string, unknown>, p = "p1", open: string[] = []) => evaluateClaim({ order: o, now: NOW, productId: p, openProductIds: new Set(open) });
  const a = f({ ...order, status: "PLACED", deliveredAt: undefined });
  assert.ok(!a.ok && a.code === "NOT_DELIVERED");
  const b = f({ ...order, deliveredAt: NOW - CLAIM_WINDOW_MS - 1000 });
  assert.ok(!b.ok && b.code === "WINDOW_CLOSED");
  const c = f(order, "p9");
  assert.ok(!c.ok && c.code === "NOT_IN_ORDER");
  const d = f(order, "p1", ["p1"]);
  assert.ok(!d.ok && d.code === "ALREADY_OPEN");
});
test("transitions and customer view", () => {
  assert.deepEqual(CLAIM_TRANSITIONS.REJECTED, []);
  assert.ok(CLAIM_TRANSITIONS.SUBMITTED.includes("UNDER_REVIEW"));
  const v = claimView("c1", { status: "UNDER_REVIEW", orderId: "o", productName: "S", reviewerNote: "secret", fee: 50 });
  assert.equal(v.fee, 0);
  assert.equal("reviewerNote" in v, false);
  assert.ok(!/insur|guarantee|refund/i.test(v.statusText));
});

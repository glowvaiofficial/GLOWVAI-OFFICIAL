import test from "node:test";
import assert from "node:assert/strict";
import { afterAttempt, isDue, isExpired, OUTBOX_MAX_AGE_MS, readItem, shouldQueue } from "../../lib/shop/pushOutboxRules";

test("only a push that tried a token and got nowhere is queued", () => {
  assert.equal(shouldQueue({ sent: 0, failed: 2 }), true);
  assert.equal(shouldQueue({ sent: 1, failed: 1 }), false);
  assert.equal(shouldQueue({ sent: 0, failed: 0 }), false, "no token: nothing to retry");
});
test("retry timing: 20 s, then 60 s, then 3 min, then give up", () => {
  const now = 1_000_000;
  const a1 = afterAttempt({ attempts: 0 }, false, now);
  assert.equal(a1.nextAt - now, 60_000);
  assert.equal(a1.done, false);
  const a2 = afterAttempt({ attempts: 1 }, false, now);
  assert.equal(a2.nextAt - now, 180_000);
  const a3 = afterAttempt({ attempts: 2 }, false, now);
  assert.deepEqual([a3.done, a3.failed], [true, true]);
  assert.deepEqual([afterAttempt({ attempts: 0 }, true, now).done, afterAttempt({ attempts: 0 }, true, now).failed], [true, false]);
});
test("due, expired and malformed items", () => {
  const item = { done: false, nextAt: 100, createdAt: 0 };
  assert.equal(isDue(item, 100), true);
  assert.equal(isDue(item, 99), false);
  assert.equal(isDue({ ...item, done: true }, 100), false);
  assert.equal(isDue(item, OUTBOX_MAX_AGE_MS + 1), false);
  assert.equal(isExpired(item, OUTBOX_MAX_AGE_MS + 1), true);
  assert.equal(readItem(null), null);
  assert.equal(readItem({ kind: "nope", targetId: "x", orderId: "y", createdAt: 1 }), null);
  assert.equal(readItem({ kind: "vendor_offer", targetId: "v", orderId: "o", createdAt: 5 })?.attempts, 0);
});

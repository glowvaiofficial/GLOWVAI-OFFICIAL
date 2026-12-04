import { test } from "node:test";
import assert from "node:assert/strict";
import { PRESENCE_REFRESH_MS, needsPresenceRefresh } from "../../lib/vendor/presence";

const online = { canOperate: true, isOnline: true };

test("an online store never seen before is refreshed", () => {
  assert.equal(needsPresenceRefresh({ ...online, lastSeenAt: null }, 1_000_000), true);
});
test("a store seen long ago is refreshed, a store seen just now is not", () => {
  const now = 10_000_000;
  assert.equal(needsPresenceRefresh({ ...online, lastSeenAt: now - PRESENCE_REFRESH_MS }, now), true);
  assert.equal(needsPresenceRefresh({ ...online, lastSeenAt: now - 5_000 }, now), false);
});
test("an offline or non-operating store is never refreshed by a poll", () => {
  const now = 10_000_000;
  assert.equal(needsPresenceRefresh({ canOperate: true, isOnline: false, lastSeenAt: null }, now), false);
  assert.equal(needsPresenceRefresh({ canOperate: false, isOnline: true, lastSeenAt: null }, now), false);
});

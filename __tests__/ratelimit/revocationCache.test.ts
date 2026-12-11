import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { RECHECK_MS, markRevocationChecked, needsRevocationCheck, resetRevocationCacheForTests } from "../../lib/shop/revocationCache";

describe("revocation check cache", () => {
  beforeEach(() => resetRevocationCacheForTests());
  test("an unseen token needs the full check; a freshly checked one does not; it expires", () => {
    assert.equal(needsRevocationCheck("t1", 1000), true);
    markRevocationChecked("t1", 1000);
    assert.equal(needsRevocationCheck("t1", 1000 + RECHECK_MS - 1), false);
    assert.equal(needsRevocationCheck("t1", 1000 + RECHECK_MS), true);
    assert.equal(needsRevocationCheck("t2", 1000), true);
  });
});

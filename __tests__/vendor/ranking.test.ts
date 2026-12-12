import test from "node:test";
import assert from "node:assert/strict";
import { rankStores, scoreOf, RANKED_PUSH_COUNT } from "../../lib/vendor/ranking";

const base = { distanceKm: 2, stockCoverage: 1, seenAgoSec: 30, acceptRate: 0.9 };
test("a store with all items in stock beats a nearer store missing items", () => {
  const r = rankStores([{ uid: "far-full", ...base, distanceKm: 6 }, { uid: "near-half", ...base, distanceKm: 0.5, stockCoverage: 0.5 }]);
  assert.equal(r[0].uid, "far-full");
});
test("nearer wins when stock is equal; a new store (unknown rate) is not punished", () => {
  const r = rankStores([{ uid: "b", ...base, distanceKm: 4 }, { uid: "a", ...base, distanceKm: 1, acceptRate: null }]);
  assert.equal(r[0].uid, "a");
});
test("scores are clamped and the order is stable", () => {
  assert.ok(scoreOf({ uid: "x", ...base, stockCoverage: 5, distanceKm: -3, seenAgoSec: -10, acceptRate: 9 }) <= 100);
  const same = rankStores([{ uid: "z", ...base }, { uid: "m", ...base }]);
  assert.deepEqual(same.map((x) => x.uid), ["m", "z"]);
  assert.equal(RANKED_PUSH_COUNT, 3);
});

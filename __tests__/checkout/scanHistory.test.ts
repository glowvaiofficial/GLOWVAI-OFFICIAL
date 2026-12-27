import test from "node:test";
import assert from "node:assert/strict";
import { expireAtFor, parseEntry } from "../../lib/shop/scanHistory";

const NOW = 1_800_000_000_000;
const ok = { scanId: "SCAN-123456", savedAt: NOW - 1000, skinScore: 71.6, skinType: "oily", concerns: [{ key: "redness", score: 0.4567 }] };

test("accepts a good summary and rounds the numbers", () => {
    assert.deepEqual(parseEntry(ok, NOW), { scanId: "SCAN-123456", savedAt: NOW - 1000, skinScore: 72, skinType: "oily", concerns: [{ key: "redness", score: 0.457 }] });
});
test("allows no skin score", () => {
    assert.equal(parseEntry({ ...ok, skinScore: null }, NOW)?.skinScore, null);
});
test("rejects bad ids, types, scores and shapes", () => {
    assert.equal(parseEntry({ ...ok, scanId: "../x" }, NOW), null);
    assert.equal(parseEntry({ ...ok, skinType: "robot" }, NOW), null);
    assert.equal(parseEntry({ ...ok, skinScore: 101 }, NOW), null);
    assert.equal(parseEntry({ ...ok, concerns: [{ key: "Bad Key", score: 0.2 }] }, NOW), null);
    assert.equal(parseEntry({ ...ok, concerns: [{ key: "redness", score: 2 }] }, NOW), null);
    assert.equal(parseEntry({ ...ok, concerns: Array(13).fill({ key: "a_b", score: 0.1 }) }, NOW), null);
    assert.equal(parseEntry(null, NOW), null);
});
test("replaces an untrustworthy phone clock with now", () => {
    assert.equal(parseEntry({ ...ok, savedAt: NOW + 10 * 86_400_000 }, NOW)?.savedAt, NOW);
    assert.equal(parseEntry({ ...ok, savedAt: NOW - 30 * 86_400_000 }, NOW)?.savedAt, NOW - 30 * 86_400_000); // a backup switched on later keeps its dates
    assert.equal(parseEntry({ ...ok, savedAt: NOW - 91 * 86_400_000 }, NOW)?.savedAt, NOW);
});
test("expires after 90 days", () => {
    assert.equal(expireAtFor(NOW) - NOW, 90 * 86_400_000);
});

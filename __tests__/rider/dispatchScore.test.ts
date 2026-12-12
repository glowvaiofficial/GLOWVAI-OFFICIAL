import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cleanDispatchSettings, rankRiders, type RiderRec } from "../../lib/rider/dispatch/logic";
import { OVER_LIMIT_SCORE, candidateOf, rankPartners, scoreOf, waveOrder, type PartnerCandidate } from "../../lib/rider/dispatch/score";
import { acceptRateOf, cleanStats, completionRateOf } from "../../lib/rider/dispatch/stats";

const NOW = 1_800_000_000_000;
const cand = (id: string, over: Partial<PartnerCandidate> = {}): PartnerCandidate => ({
  partnerId: id, distanceKm: 2, cashHeldRatio: 0.2, recentAcceptRate: 0.8, recentCompletionRate: 0.9, freshnessSec: 60, ...over,
});
const rider = (id: string, over: Partial<RiderRec> = {}): RiderRec => ({
  id, name: id, active: true, source: "rider-signup", approved: true, online: true, lastSeenAt: NOW - 1000, servicePincodes: ["520001"],
  lat: null, lng: null, locAt: null, idleSince: 100, openCount: 0, cashBalance: 0, ...over,
});

describe("score ordering", () => {
  test("nearer, more reliable riders come first", () => {
    const r = rankPartners([cand("far", { distanceKm: 9 }), cand("near", { distanceKm: 0.5 }), cand("flaky", { distanceKm: 0.5, recentAcceptRate: 0.1, recentCompletionRate: 0.2 })]);
    assert.deepEqual(r.map((x) => x.partnerId), ["near", "flaky", "far"]);
  });
  test("the formula: weights 40/25/15/15/5", () => {
    assert.equal(scoreOf(cand("a", { distanceKm: 0, cashHeldRatio: 0, recentAcceptRate: 1, recentCompletionRate: 1, freshnessSec: 0 })), 100);
    assert.equal(scoreOf(cand("a", { distanceKm: 5, cashHeldRatio: 0.5, recentAcceptRate: 0.5, recentCompletionRate: 0.5, freshnessSec: 900 })), 50);
  });
  test("inputs are clamped", () => {
    assert.equal(scoreOf(cand("a", { distanceKm: -5, recentAcceptRate: 9, recentCompletionRate: 9, freshnessSec: -4, cashHeldRatio: -3 })), 100);
    assert.ok(Number.isFinite(scoreOf(cand("a", { distanceKm: NaN, freshnessSec: NaN, recentAcceptRate: NaN, cashHeldRatio: NaN }))));
  });
  test("a rider at or over the cash limit scores lowest, even when nearest and perfect", () => {
    const r = rankPartners([cand("full", { distanceKm: 0, cashHeldRatio: 1, recentAcceptRate: 1, recentCompletionRate: 1 }), cand("over", { cashHeldRatio: 3 }), cand("worst", { distanceKm: 10, cashHeldRatio: 0.99, recentAcceptRate: 0, recentCompletionRate: 0, freshnessSec: 5000 })]);
    assert.equal(r[0].partnerId, "worst");
    assert.deepEqual(r.slice(1).map((x) => x.score), [OVER_LIMIT_SCORE, OVER_LIMIT_SCORE]);
  });
  test("a new rider with unknown stats is not punished", () => {
    const neutral = scoreOf(cand("n", { recentAcceptRate: null, recentCompletionRate: null, distanceKm: null }));
    const mediocre = scoreOf(cand("m", { recentAcceptRate: 0.4, recentCompletionRate: 0.4, distanceKm: null }));
    assert.ok(neutral > mediocre);
    const known = scoreOf(cand("k", { recentAcceptRate: 0.7, recentCompletionRate: 0.7 }));
    assert.equal(scoreOf(cand("u", { recentAcceptRate: null, recentCompletionRate: null })), known);
  });
  test("ties are stable by partner id, whatever the input order", () => {
    const a = rankPartners([cand("c"), cand("a"), cand("b")]).map((x) => x.partnerId);
    const b = rankPartners([cand("b"), cand("c"), cand("a")]).map((x) => x.partnerId);
    assert.deepEqual(a, ["a", "b", "c"]);
    assert.deepEqual(a, b);
  });
});

describe("flag OFF keeps today's order exactly", () => {
  const store = { lat: 16.5, lng: 80.6 };
  const riders = [
    rider("r1", { lat: 16.52, lng: 80.62, locAt: NOW - 1000, idleSince: 5 }),
    rider("r2", { lat: 16.51, lng: 80.61, locAt: NOW - 1000, idleSince: 9, cashBalance: 99999 }),
    rider("r3", { idleSince: 1 }),
    rider("r4", { lat: 16.6, lng: 80.7, locAt: NOW - 1000, idleSince: 2 }),
    rider("r5", { idleSince: 1 }),
  ];
  const existing = rankRiders(riders, store, NOW).map((r) => r.id);
  const scored = rankPartners(riders.map((r) => candidateOf(r, store, NOW, 5000, null)));
  test("scoring changes the order (so the check below is meaningful)", () => {
    assert.notDeepEqual(scored.map((s) => s.partnerId), existing);
  });
  test("OFF returns the existing ordering function's result unchanged", () => {
    assert.deepEqual(waveOrder(existing, scored, false), existing);
    assert.deepEqual(waveOrder(existing, [], false), existing);
  });
  test("ON uses the score order, with the rider over the cash limit last", () => {
    const on = waveOrder(existing, scored, true);
    assert.deepEqual(on, scored.map((s) => s.partnerId));
    assert.equal(on[on.length - 1], "r2");
  });
  test("ON falls back to the existing order when the score names different riders", () => {
    assert.deepEqual(waveOrder(existing, scored.slice(1), true), existing);
  });
});

describe("settings flag and stats rules", () => {
  test("rankingEnabled defaults to false and is true only for true", () => {
    assert.equal(cleanDispatchSettings(null).rankingEnabled, false);
    assert.equal(cleanDispatchSettings({ rankingEnabled: "yes" }).rankingEnabled, false);
    assert.equal(cleanDispatchSettings({ rankingEnabled: true }).rankingEnabled, true);
  });
  test("rates are null with too little history", () => {
    assert.equal(acceptRateOf(cleanStats({ offered: 4, accepted: 4 })), null);
    assert.equal(acceptRateOf(cleanStats({ offered: 10, accepted: 7 })), 0.7);
    assert.equal(completionRateOf(cleanStats({ delivered: 2 })), null);
    assert.equal(completionRateOf(cleanStats({ delivered: 3, failed: 1 })), 0.75);
    assert.deepEqual(cleanStats({ offered: -2, accepted: "x", declined: 1.9 }), { offered: 0, accepted: 0, declined: 1, delivered: 0, failed: 0 });
  });
});

import { alreadyAcceptedBy } from "../../lib/rider/dispatch/logic";
test("a repeated accept by the partner who already holds the order is recognised (retry-safe); anyone else is not", () => {
  assert.equal(alreadyAcceptedBy({ deliveryPartnerId: "p1" }, "p1"), true);
  assert.equal(alreadyAcceptedBy({ deliveryPartnerId: "p1" }, "p2"), false);
  assert.equal(alreadyAcceptedBy({}, "p1"), false);
});

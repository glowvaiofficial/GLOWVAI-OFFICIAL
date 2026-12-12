import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NO_PAYOUT, cleanPayout, earningOfOrder, payoutConfigured, payoutFor, resolveEarning, storedEarning } from "../../lib/rider/payout";
import { DISPATCH_LIMITS, cleanDispatchSettings, offerView } from "../../lib/rider/dispatch/logic";
import { NO_RATES, type Doc } from "../../lib/rider/rules";

const rule = (over: Record<string, unknown> = {}) => cleanPayout({ payout: { enabled: true, base: 20, perKm: 5, ...over } });

describe("payout rule is clean and never invents money", () => {
  test("absent, empty or junk means not set", () => {
    for (const d of [null, undefined, {}, { payout: null }, { payout: "x" }, { payout: [] }]) assert.deepEqual(cleanPayout(d as Doc), NO_PAYOUT);
    assert.equal(payoutConfigured(NO_PAYOUT), false);
    assert.deepEqual(payoutFor(NO_PAYOUT, 5), { amount: 0, configured: false });
  });
  test("switched off, or on with nothing to pay, is not configured", () => {
    assert.equal(payoutConfigured(rule({ enabled: false })), false);
    assert.equal(payoutConfigured(rule({ base: 0, perKm: 0 })), false);
    assert.equal(payoutFor(rule({ enabled: false }), 5).amount, 0);
  });
  test("values are clamped and negatives or text are dropped", () => {
    const r = cleanPayout({ payout: { enabled: true, base: 999999, perKm: -3, min: "abc", max: 1e9 } });
    assert.equal(r.base, 2000);
    assert.equal(r.perKm, 0);
    assert.equal(r.min, null);
    assert.equal(r.max, 5000);
    assert.equal(cleanPayout({ payout: { enabled: "true", base: 10 } }).enabled, false);
  });
  test("max below min is lifted to min", () => {
    const r = rule({ min: 30, max: 10 });
    assert.equal(r.max, 30);
  });
});

describe("payoutFor", () => {
  test("base + per km, whole rupees", () => {
    assert.equal(payoutFor(rule(), 3).amount, 35);
    assert.equal(payoutFor(rule({ perKm: 4.5 }), 3.3).amount, 35); // 20 + 14.85 = 34.85 -> 35
    assert.equal(payoutFor(rule({ perKm: 4.5 }), 3).amount, 34); // 33.5 -> 34
    assert.ok(Number.isInteger(payoutFor(rule({ perKm: 3.37 }), 2.9).amount));
  });
  test("minimum and maximum", () => {
    assert.equal(payoutFor(rule({ min: 40 }), 1).amount, 40);
    assert.equal(payoutFor(rule({ max: 50 }), 20).amount, 50);
    assert.equal(payoutFor(rule({ min: 40, max: 50 }), 3).amount, 40);
  });
  test("unknown distance pays the base, distance is capped at 100 km", () => {
    assert.equal(payoutFor(rule(), null).amount, 20);
    assert.equal(payoutFor(rule(), -4).amount, 20);
    assert.equal(payoutFor(rule(), 5000).amount, 520);
  });
});

describe("resolveEarning and stored earning", () => {
  test("nothing set anywhere: 0 and not configured", () => {
    assert.deepEqual(resolveEarning(NO_PAYOUT, NO_RATES, 4), { amount: 0, configured: false });
  });
  test("the older per-delivery rate still works when no rule is set", () => {
    assert.deepEqual(resolveEarning(NO_PAYOUT, { base: 30, perKm: 5, incentive: 0 }, 4), { amount: 50, configured: true });
  });
  test("the new rule wins over the older rate", () => {
    assert.deepEqual(resolveEarning(rule(), { base: 99, perKm: 9, incentive: 9 }, 2), { amount: 30, configured: true });
  });
  test("an accepted order keeps its stored amount whatever the rule says now", () => {
    const order: Doc = { dispatch: { rider: { riderEarning: 42, earningConfigured: true } } };
    assert.equal(storedEarning(order), 42);
    assert.deepEqual(earningOfOrder(order, rule({ base: 500 }), NO_RATES, 3), { amount: 42, configured: true });
    assert.equal(storedEarning({ dispatch: { rider: { riderEarning: 4.5 } } }), null);
    assert.equal(storedEarning({ dispatch: { rider: { riderEarning: -1 } } }), null);
    assert.equal(storedEarning({}), null);
  });
  test("a stored zero from before any rate was set stays 0 and not configured", () => {
    const order: Doc = { dispatch: { rider: { riderEarning: 0, earningConfigured: false } } };
    assert.deepEqual(earningOfOrder(order, rule(), NO_RATES, 3), { amount: 0, configured: false });
  });
});

describe("response shapes (additive)", () => {
  const order: Doc = {
    orderId: "GV-1", status: "READY_FOR_PICKUP", payment: { method: "COD" }, pricing: { grandTotal: 450 }, items: [{ quantity: 1 }],
    shippingAddress: { area: "A", pincode: "520001", lat: 16.5, lng: 80.65 },
    dispatch: { rider: { wave: 1, waveEndsAt: 1_800_000_030_000, offeredTo: ["a"], declinedBy: [] } },
  };
  const store: Doc = { storeName: "S", pincode: "520002", lat: 16.5, lng: 80.6 };
  const NOW = 1_800_000_000_000;
  test("offer carries earning and earningConfigured, with the old fields intact", () => {
    const v = offerView(order, store, NO_RATES, null, "GV-1", NOW, rule());
    assert.equal(v.earningConfigured, true);
    assert.ok(Number.isInteger(v.earning) && v.earning > 20);
    for (const k of ["orderId", "pickup", "drop", "distanceKm", "tripKm", "etaMin", "payment", "itemsCount", "secondsLeft", "expiresAt", "targeted"]) assert.ok(k in v, k);
  });
  test("offer with no rule: earning 0, not configured", () => {
    const v = offerView(order, store, NO_RATES, null, "GV-1", NOW);
    assert.equal(v.earning, 0);
    assert.equal(v.earningConfigured, false);
  });
  test("dispatch settings are unchanged by the payout field", () => {
    assert.deepEqual(Object.keys(cleanDispatchSettings({ payout: { base: 5 } })).sort(), ["cashLimit", "maxOpenDeliveries", "rankingEnabled", "waveSeconds", "waveSizes"]);
  });
  test("rider routes keep their per-minute limits", () => {
    assert.equal(DISPATCH_LIMITS.offers.partner, 60);
    assert.equal(DISPATCH_LIMITS.offerAction.partner, 20);
  });
});

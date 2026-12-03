import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  cashPending, cleanRates, earningFor, istDay, mapLinks, maskPhone, pickupCodeState, planAccept, planDecline, validProof, weekKey, haversineKm, etaMinutes, type Doc,
} from "../../lib/rider/rules";

const order = (over: Doc = {}): Doc => ({ status: "READY_FOR_PICKUP", deliveryPartnerId: "p1", ...over });

describe("delivery partner portal rules", () => {
  test("accept and decline only for the assigned partner before pickup", () => {
    assert.equal(planAccept(order(), null, "p1").ok, true);
    assert.equal(planAccept(order(), null, "p2").ok, false);
    assert.equal(planAccept(order({ status: "OUT_FOR_DELIVERY" }), null, "p1").ok, false);
    assert.equal(planDecline(order(), { fulfilment: "CANCELLED" }, "p1").ok, false);
  });
  test("pickup code state: missing, locked, open", () => {
    assert.equal(pickupCodeState(order(), 1000), "MISSING");
    assert.equal(pickupCodeState(order({ pickupCode: { hash: "x", lockedUntil: 5000 } }), 1000), "LOCKED");
    assert.equal(pickupCodeState(order({ pickupCode: { hash: "x", lockedUntil: 0 } }), 1000), "OPEN");
  });
  test("COD cash must be recorded before completion", () => {
    assert.equal(cashPending({ payment: { method: "COD" } }), true);
    assert.equal(cashPending({ payment: { method: "COD" }, cashCollectedAt: 1 }), false);
    assert.equal(cashPending({ payment: { method: "ONLINE", status: "PAID" } }), false);
  });
  test("earning = base + per-km + incentive", () => {
    const r = cleanRates({ base: 30, perKm: 5, incentive: 10 });
    assert.equal(earningFor(r, 4).amount, 60);
    assert.equal(earningFor(r, null).amount, 40);
    assert.deepEqual(cleanRates({ base: -4, perKm: "x" }), { base: 0, perKm: 0, incentive: 0 });
  });
  test("settlement week starts Monday (IST)", () => {
    // 2026-12-03 is a Thursday
    const t = Date.parse("2026-12-03T10:00:00+05:30");
    assert.equal(istDay(t), "2026-12-03");
    assert.equal(weekKey(t), "2026-11-30");
    assert.equal(weekKey(Date.parse("2026-12-06T23:30:00+05:30")), "2026-11-30");
  });
  test("phone mask, map links, distance hint", () => {
    assert.equal(maskPhone("9876543210"), "98••••••10");
    const l = mapLinks("Shop, Vijayawada", { lat: 16.5, lng: 80.6 });
    assert.match(l.geo, /^geo:16.5,80.6/);
    assert.match(l.osm, /openstreetmap/);
    assert.match(mapLinks("a b", null).google, /query=a%20b/);
    const km = haversineKm({ lat: 16.5, lng: 80.6 }, { lat: 16.55, lng: 80.6 });
    assert.ok(km > 5 && km < 6);
    assert.ok(etaMinutes(km) >= 3);
  });
  test("proof photo must be a small JPEG data URL", () => {
    assert.equal(validProof("data:image/jpeg;base64,/9j/4AAQ"), true);
    assert.equal(validProof("data:image/png;base64,AAAA"), false);
    assert.equal(validProof("data:image/jpeg;base64,/9j/" + "A".repeat(200_000)), false);
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { cacheKey, isIndiaPoint, metersBetween, parsePoint, parseRoutesBody, parseRoutesBodyAll, altsCacheKey } from "../../lib/shop/routingRules";

test("points: parsed and kept inside India", () => {
  assert.deepEqual(parsePoint("16.5062,80.648"), { lat: 16.5062, lng: 80.648 });
  assert.equal(parsePoint("51.5,-0.12"), null);
  assert.equal(parsePoint("abc"), null);
  assert.equal(parsePoint(undefined), null);
  assert.equal(isIndiaPoint({ lat: 0, lng: 0 }), false);
});
test("trips from the same ~110 m cell share a cache key", () => {
  const a = cacheKey({ lat: 16.50621, lng: 80.64801 }, { lat: 16.5193, lng: 80.6305 });
  const b = cacheKey({ lat: 16.50649, lng: 80.64849 }, { lat: 16.5193, lng: 80.6305 });
  assert.equal(a, b);
});
test("distance", () => {
  assert.ok(Math.abs(metersBetween({ lat: 16.5, lng: 80.6 }, { lat: 16.51, lng: 80.6 }) - 1112) < 5);
});
test("routes body", () => {
  assert.deepEqual(parseRoutesBody({ routes: [{ duration: "695s", distanceMeters: 4074, polyline: { encodedPolyline: "{zvcBmqfkNZEF?LKN@" } }] }), { polyline: "{zvcBmqfkNZEF?LKN@", distanceM: 4074, durationMin: 12 });
  assert.equal(parseRoutesBody({ routes: [] }), null);
  assert.equal(parseRoutesBody(null), null);
  assert.equal(parseRoutesBody({ routes: [{ duration: "x", distanceMeters: 1, polyline: { encodedPolyline: "abcdefgh" } }] }), null);
});

import { carriedEtaMinutes, routedEtaMinutes } from "../../lib/shop/tracking";
test("routed arrival estimate: road minutes plus handover, inside the usual limits", () => {
  assert.equal(routedEtaMinutes(12), 14);
  assert.equal(routedEtaMinutes(0.2), 3);
  assert.equal(routedEtaMinutes(500), 90);
});

test("routes body, all: up to 3, fastest first, unusable ones dropped", () => {
  const r = (d: string, m: number, p: string) => ({ duration: d, distanceMeters: m, polyline: { encodedPolyline: p } });
  const all = parseRoutesBodyAll({ routes: [r("900s", 5000, "aaaaaaaa"), r("600s", 4000, "bbbbbbbb"), { duration: "x" }, r("700s", 4500, "cccccccc"), r("800s", 4800, "dddddddd")] });
  assert.deepEqual(all.map((x) => x.polyline), ["bbbbbbbb", "cccccccc", "dddddddd"]);
  assert.equal(all[0].durationMin, 10);
  assert.deepEqual(parseRoutesBodyAll({ routes: [] }), []);
  assert.deepEqual(parseRoutesBodyAll(null), []);
  assert.deepEqual(parseRoutesBodyAll({ routes: "x" }), []);
});
test("alternatives cache key differs from the single-route key", () => {
  const a = { lat: 16.5062, lng: 80.648 };
  const b = { lat: 16.5193, lng: 80.6305 };
  assert.notEqual(altsCacheKey(a, b), cacheKey(a, b));
});
test("between road lookups the last road time shrinks with the distance, and does not jump to the formula", () => {
  const last = { km: 3, drivingMin: 14 };
  assert.equal(carriedEtaMinutes(last, 3), 16);
  assert.equal(carriedEtaMinutes(last, 1.5), 9);
  assert.equal(carriedEtaMinutes(last, 0), 2);
  assert.equal(carriedEtaMinutes(null, 3), null);
  assert.equal(carriedEtaMinutes({ km: 0, drivingMin: 5 }, 1), null);
});

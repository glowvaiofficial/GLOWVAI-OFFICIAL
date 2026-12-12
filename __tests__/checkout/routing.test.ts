import test from "node:test";
import assert from "node:assert/strict";
import { cacheKey, isIndiaPoint, metersBetween, parsePoint, parseRoutesBody } from "../../lib/shop/routingRules";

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

import { routedEtaMinutes } from "../../lib/shop/tracking";
test("routed arrival estimate: road minutes plus handover, inside the usual limits", () => {
  assert.equal(routedEtaMinutes(12), 14);
  assert.equal(routedEtaMinutes(0.2), 3);
  assert.equal(routedEtaMinutes(500), 90);
});

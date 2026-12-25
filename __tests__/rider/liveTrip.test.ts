import { test } from "node:test";
import assert from "node:assert/strict";
import { liveTripDoc } from "../../lib/rider/liveTrip";

test("a live trip holds the customer, a rounded point and times, and nothing about the rider", () => {
  const now = 1_800_000_000_000;
  const doc = liveTripDoc({ userId: "c1", deliveryPartnerId: "r1", customerPhone: "x" }, 17.7430249, 83.3335961, now, 900_000);
  assert.deepEqual(doc, { uid: "c1", lat: 17.74302, lng: 83.3336, at: now, expiresAt: new Date(now + 900_000) });
  assert.equal(liveTripDoc({}, 1, 2, now, 1), null);
});

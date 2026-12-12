import test from "node:test";
import assert from "node:assert/strict";
import { adDayKey, capReached, cleanCampaign, counterId, isLive, parseEvent, parsePlacement, toPublicAd } from "../../lib/shop/ads";

const base = { title: "Glow serum", body: "Brighter skin", imageUrl: "https://x.com/a.jpg", target: { kind: "brand", value: "Acme" }, placement: "home", status: "ACTIVE", startsAt: 1000, endsAt: 5000, dailyImpressionCap: 0 };

test("cleanCampaign accepts a good doc and rejects bad ones", () => {
  assert.ok(cleanCampaign("c1", base));
  assert.equal(cleanCampaign("c1", { ...base, imageUrl: "http://x.com/a.jpg" }), null);
  assert.equal(cleanCampaign("c1", { ...base, title: "x".repeat(61) }), null);
  assert.equal(cleanCampaign("c1", { ...base, body: "x".repeat(121) }), null);
  assert.equal(cleanCampaign("c1", { ...base, placement: "footer" }), null);
  assert.equal(cleanCampaign("c1", { ...base, target: { kind: "x", value: "y" } }), null);
  assert.equal(cleanCampaign("bad id!", base), null);
  assert.equal(cleanCampaign("c1", null), null);
});
test("isLive honours status and window", () => {
  const c = cleanCampaign("c1", base)!;
  assert.equal(isLive(c, 2000), true);
  assert.equal(isLive(c, 999), false);
  assert.equal(isLive(c, 5000), false);
  assert.equal(isLive({ ...c, status: "PAUSED" }, 2000), false);
  assert.equal(isLive({ ...c, status: "ENDED" }, 2000), false);
  assert.equal(isLive({ ...c, endsAt: 0 }, 9e12), true);
});
test("timestamps from Firestore shapes are read", () => {
  const c = cleanCampaign("c1", { ...base, startsAt: { toMillis: () => 7 }, endsAt: { _seconds: 9 } })!;
  assert.equal(c.startsAt, 7);
  assert.equal(c.endsAt, 9000);
});
test("daily cap and counter ids", () => {
  const c = cleanCampaign("c1", { ...base, dailyImpressionCap: 10 })!;
  assert.equal(capReached(c, 9), false);
  assert.equal(capReached(c, 10), true);
  assert.equal(capReached({ ...c, dailyImpressionCap: 0 }, 1e9), false);
  assert.equal(adDayKey(Date.UTC(2026, 11, 5)), "20261205");
  assert.equal(counterId("c1", Date.UTC(2026, 0, 31)), "c1__20260131");
});
test("public ad carries no private field and is labelled Sponsored", () => {
  const p = toPublicAd(cleanCampaign("c1", { ...base, dailyImpressionCap: 5 })!) as unknown as Record<string, unknown>;
  assert.deepEqual(Object.keys(p).sort(), ["body", "id", "imageUrl", "label", "placement", "target", "title"]);
  assert.equal(p.label, "Sponsored");
});
test("event and placement parsing", () => {
  assert.deepEqual(parseEvent({ campaignId: "c1", kind: "click" }), { campaignId: "c1", kind: "click" });
  assert.equal(parseEvent({ campaignId: "c1", kind: "view" }), null);
  assert.equal(parseEvent({ campaignId: "../x", kind: "click" }), null);
  assert.equal(parseEvent("x"), null);
  assert.equal(parsePlacement("search"), "search");
  assert.equal(parsePlacement("zzz"), null);
});

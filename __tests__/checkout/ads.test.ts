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

test("funding: missing or unknown reads as SPONSORED; the three values are kept", () => {
  assert.equal(cleanCampaign("c1", base)!.funding, "SPONSORED");
  assert.equal(cleanCampaign("c1", { ...base, funding: "nonsense" })!.funding, "SPONSORED");
  assert.equal(cleanCampaign("c1", { ...base, funding: "GLOWVAI_FUNDED" })!.funding, "GLOWVAI_FUNDED");
  assert.equal(cleanCampaign("c1", { ...base, funding: "BRAND_FUNDED" })!.funding, "BRAND_FUNDED");
});
test("parseFunding is strict for writers", async () => {
  const { parseFunding } = await import("../../lib/shop/ads");
  assert.equal(parseFunding(undefined), undefined);
  assert.equal(parseFunding("BRAND_FUNDED"), "BRAND_FUNDED");
  assert.equal(parseFunding("brand_funded"), null);
  assert.equal(parseFunding(5), null);
});
test("funding never reaches customers and does not change serving", async () => {
  const { canServe } = await import("../../lib/shop/ads");
  const a = cleanCampaign("c1", { ...base, funding: "BRAND_FUNDED", dailyImpressionBudget: 10 })!;
  const b = cleanCampaign("c1", { ...base, dailyImpressionBudget: 10 })!;
  const pub = toPublicAd(a) as unknown as Record<string, unknown>;
  assert.ok(!("funding" in pub));
  assert.ok(!JSON.stringify(pub).includes("FUNDED"));
  for (const t of [{ impressions: 0, clicks: 0 }, { impressions: 10, clicks: 0 }]) assert.equal(canServe(a, t), canServe(b, t));
  assert.equal(isLive(a, 2000), isLive(b, 2000));
});

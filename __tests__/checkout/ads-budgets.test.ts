import test from "node:test";
import assert from "node:assert/strict";
import { canServe, cleanCampaign, cleanCities, clickBudgetUsed, hasDailyLimit, impressionBudgetUsed, matchesCity, parseEvent } from "../../lib/shop/ads";

const base = { title: "Glow serum", body: "Brighter skin", imageUrl: "https://x.com/a.jpg", target: { kind: "brand", value: "Acme" }, placement: "home", status: "ACTIVE", startsAt: 1000, endsAt: 5000, dailyImpressionCap: 0 };
const none = { impressions: 0, clicks: 0 };

test("a campaign without the new fields behaves exactly as before", () => {
  const c = cleanCampaign("c1", base)!;
  assert.equal(c.dailyImpressionBudget, 0);
  assert.equal(c.dailyClickBudget, 0);
  assert.deepEqual(c.cities, []);
  assert.equal(c.conversionCount, 0);
  assert.equal(hasDailyLimit(c), false);
  assert.equal(canServe(c, { impressions: 1e9, clicks: 1e9 }), true);
  assert.equal(matchesCity(c, "Chennai"), true);
  assert.equal(matchesCity(c, undefined), true);
  const capped = cleanCampaign("c1", { ...base, dailyImpressionCap: 10 })!;
  assert.equal(canServe(capped, { impressions: 9, clicks: 0 }), true);
  assert.equal(canServe(capped, { impressions: 10, clicks: 0 }), false);
});
test("impression budget stops serving; 0 or junk means unlimited", () => {
  const c = cleanCampaign("c1", { ...base, dailyImpressionBudget: 100 })!;
  assert.equal(hasDailyLimit(c), true);
  assert.equal(impressionBudgetUsed(c, 99), false);
  assert.equal(canServe(c, { impressions: 100, clicks: 0 }), false);
  assert.equal(canServe(c, none), true);
  for (const bad of [0, -5, "x", null, NaN]) assert.equal(cleanCampaign("c1", { ...base, dailyImpressionBudget: bad })!.dailyImpressionBudget, 0);
});
test("click budget", () => {
  const c = cleanCampaign("c1", { ...base, dailyClickBudget: 5 })!;
  assert.equal(clickBudgetUsed(c, 4), false);
  assert.equal(clickBudgetUsed(c, 5), true);
  assert.equal(canServe(c, { impressions: 0, clicks: 5 }), false);
});
test("city filter applies only when the campaign has cities AND the request sends one", () => {
  const c = cleanCampaign("c1", { ...base, cities: [" Chennai ", "MUMBAI", "chennai", 7] })!;
  assert.deepEqual(c.cities, ["chennai", "mumbai"]);
  assert.equal(matchesCity(c, "Chennai"), true);
  assert.equal(matchesCity(c, "  mumbai "), true);
  assert.equal(matchesCity(c, "Delhi"), false);
  assert.equal(matchesCity(c, null), true);
  assert.equal(matchesCity(c, ""), true);
  assert.deepEqual(cleanCities("nope"), []);
  assert.equal(cleanCities(Array.from({ length: 80 }, (_, i) => `c${i}`)).length, 50);
});
test("conversionCount is read as a non-negative integer; conversion is an allowed event", () => {
  assert.equal(cleanCampaign("c1", { ...base, conversionCount: 7.9 })!.conversionCount, 7);
  assert.equal(cleanCampaign("c1", { ...base, conversionCount: -3 })!.conversionCount, 0);
  assert.deepEqual(parseEvent({ campaignId: "c1", kind: "conversion" }), { campaignId: "c1", kind: "conversion" });
  assert.equal(parseEvent({ campaignId: "c1", kind: "purchase" }), null);
});

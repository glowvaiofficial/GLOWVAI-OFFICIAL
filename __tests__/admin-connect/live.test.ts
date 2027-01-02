import { test } from "node:test";
import assert from "node:assert/strict";
import { createFeedCache, type RawProduct } from "../../lib/catalog/feed";
import { handleFeed } from "../../lib/catalog/feedRoute";
import { availabilityFor, resetAvailabilityCache } from "../../lib/catalog/availability";
import { toldAt, touchLive } from "../../lib/shop/live";

test("the time a phone names is never in the future, and nonsense is no time", () => {
  assert.equal(toldAt("1798879161797", 1798879161800), 1798879161797);
  assert.equal(toldAt("1798879161797", 5), 5);
  for (const bad of ["", "abc", null, undefined, -3, 1.5, "99"]) assert.equal(toldAt(bad, 1e13), 0);
});

test("telling the apps never fails the change that was saved", async () => {
  await touchLive({ collection: () => { throw new Error("down"); } } as never, "stockAt");
});

test("a saved price is in the feed at once for a phone that was told, and the cache serves the others", async () => {
  let t = 1_000_000;
  let price = 500;
  let reads = 0;
  const row = (): RawProduct => ({ id: "p1", data: { status: "PUBLISHED", productName: "Serum", brandName: "Brand", brandPrice: price, mrp: 600, category: "Serums", pictures: ["https://a.test/1.jpg"], updatedAt: t } }) as unknown as RawProduct;
  const cache = createFeedCache({ now: () => t, log: () => undefined, source: { full: async () => [row()], delta: async () => { reads++; return [row()]; }, unlisted: async () => [] } as never });
  const ask = async (at?: number) => {
    const r = await handleFeed(cache, { query: new URLSearchParams({ app: "v2", ...(at ? { at: String(at) } : {}) }), header: () => null, includeV2Env: false, now: t });
    return { price: (r.body as { items: { price: number }[] }).items[0]?.price, cache: r.headers["Cache-Control"] };
  };
  assert.equal((await ask()).price, 500);
  t += 1000;
  price = 450;
  const saved = (t = 1_798_879_161_797);
  assert.equal(reads, 0);
  t += 2000;
  const told = await ask(saved);
  assert.equal(told.price, 450);
  assert.match(told.cache, /s-maxage/);
  const before = reads;
  await ask(saved);
  assert.equal(reads, before, "the same change is read once");
});

test("stock saved by a store skips the older answer", async () => {
  resetAvailabilityCache();
  let asked = 0;
  const reader = { storesServing: async () => { asked++; return []; }, optionIds: async () => new Map(), stockLines: async () => new Map() };
  const input = { pincode: "520001", productIds: ["p1"], variantIds: {} };
  await availabilityFor(reader, input, 1000);
  await availabilityFor(reader, input, 2000);
  assert.equal(asked, 1);
  await availabilityFor(reader, input, 3000, false, 2500);
  await availabilityFor(reader, input, 3500, false, 2500);
  assert.equal(asked, 2);
});

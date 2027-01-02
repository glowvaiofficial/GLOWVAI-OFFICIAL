// Catalogue feed: pagination, delta, single flight, stale on error, rate limit, old-client exclusion.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createFeedCache, buildFull, pageOf, toFeedRow, encodeCursor, MAX_LIMIT, MAX_PAGE_BYTES,
  type FeedSource, type RawProduct, type Snapshot, type FeedRow,
} from "../../lib/catalog/feed";
import { handleFeed } from "../../lib/catalog/feedRoute";
import { memoryCheck } from "../../lib/shop/rateLimit";

const T0 = 1_800_000_000_000;
const iso = (ms: number) => new Date(ms).toISOString();
const doc = (n: number, over: Record<string, unknown> = {}): RawProduct => ({
  id: `p${String(n).padStart(5, "0")}`,
  data: {
    status: "PUBLISHED", productName: `Serum ${n}`, brandName: "Acme", brandPrice: 500, brandDiscount: 20, volume: "30 ml",
    category: "Skincare", subcategory: "Serum", pictures: ["https://x.test/a.jpg", "https://x.test/b.jpg", "https://x.test/c.jpg"],
    description: "LONG TEXT SHOULD NOT SHIP", ingredients: "x", updatedAt: iso(T0 + n), ...over,
  },
});
const many = (n: number) => Array.from({ length: n }, (_, i) => doc(i + 1));

function fakeSource(initial: RawProduct[]) {
  const state = { docs: initial, fullCalls: 0, deltaCalls: 0, unlistedCalls: 0, fail: false, delayMs: 0 };
  const source: FeedSource = {
    async full() {
      state.fullCalls++;
      if (state.delayMs) await new Promise((r) => setTimeout(r, state.delayMs));
      if (state.fail) throw new Error("boom");
      return state.docs.filter((d) => d.data.status === "PUBLISHED" || d.data.status === "PUBLISHED_V2");
    },
    async delta(since) {
      state.deltaCalls++;
      if (state.fail) throw new Error("boom");
      return state.docs.filter((d) => Date.parse(String(d.data.updatedAt)) > since);
    },
    async unlisted(since) {
      state.unlistedCalls++;
      if (state.fail) throw new Error("boom");
      return state.docs.filter((d) => d.data.status !== "PUBLISHED" && d.data.status !== "PUBLISHED_V2" && Date.parse(String(d.data.updatedAt)) > since);
    },
  };
  return { state, source };
}

function snapshotOf(raw: RawProduct[], now = T0 + 10_000): Snapshot {
  return buildFull(raw, null, now);
}
const ids = (rows: FeedRow[]) => rows.map((r) => r.id);

describe("card fields only", () => {
  test("a row carries the card fields and at most 2 pictures, never the long text", () => {
    const row = toFeedRow("a1", doc(1).data)!;
    assert.deepEqual(Object.keys(row).sort(), ["brand", "category", "createdAt", "discountPercent", "id", "mrp", "name", "pics", "price", "size", "stock", "subcategory", "updatedAt", "v2"].sort());
    assert.equal(row.pics.length, 2);
    assert.equal(row.mrp, 625);
    assert.ok(!JSON.stringify(row).includes("LONG TEXT"));
  });
  test("a cut-out is sent only from our storage and only for the picture shown now", () => {
    const url = "https://storage.googleapis.com/b/cut/a.webp";
    const row = (cutout: unknown) => toFeedRow("a", doc(1, { cutout }).data)!;
    assert.equal(row({ url, from: "https://x.test/a.jpg" }).cut, url);
    assert.equal(row({ url, from: "https://x.test/old.jpg" }).cut, undefined);
    assert.equal(row({ url: "https://evil.test/a.webp", from: "https://x.test/a.jpg" }).cut, undefined);
    assert.equal(row("x").cut, undefined);
  });
  test("small variant lists pass through; oversized ones are left out", () => {
    const v = [{ id: "s", label: "30 ml", price: 500 }];
    assert.deepEqual(toFeedRow("a", doc(1, { variants: v }).data)!.variants, v);
    assert.equal(toFeedRow("a", doc(1).data)!.variants, undefined);
    assert.equal(toFeedRow("a", doc(1, { variants: Array.from({ length: 13 }, (_, i) => ({ id: i })) }).data)!.variants, undefined);
  });
  test("unlisted products give no row (no price, no name, no picture, draft)", () => {
    assert.equal(toFeedRow("a", doc(1, { brandPrice: 0 }).data), null);
    assert.equal(toFeedRow("a", doc(1, { productName: " " }).data), null);
    assert.equal(toFeedRow("a", doc(1, { pictures: [] }).data), null);
    assert.equal(toFeedRow("a", doc(1, { status: "DRAFT" }).data), null);
  });
});

describe("skin facts", () => {
  const facts = (over: Record<string, unknown>) => {
    const { concerns, keyActives, skinType } = toFeedRow("a", doc(1, over).data)!;
    return { concerns, keyActives, skinType };
  };
  test("left out entirely when the product has none; the ingredients text is never used", () => {
    for (const over of [{}, { concerns: "", keyActives: " , ", skinType: null, attributes: { concerns: [] } }, { concerns: 7, attributes: "x" }]) {
      const row = toFeedRow("a", doc(1, over).data)!;
      for (const key of ["concerns", "keyActives", "skinType"]) assert.ok(!(key in row), key);
    }
  });
  test("the text fields are split on commas and new lines, keeping their spelling", () => {
    assert.deepEqual(facts({ concerns: "Acne, Dark Spots\nacne", keyActives: "Niacinamide 10%, Zinc PCA", skinType: "Oily,Combination" }),
      { concerns: ["Acne", "Dark Spots"], keyActives: ["Niacinamide 10%", "Zinc PCA"], skinType: "Oily, Combination" });
  });
  test("attributes win, field by field; vendor ingredientTags count as key actives", () => {
    assert.deepEqual(facts({ concerns: "old", skinType: "Dry", attributes: { concerns: ["Acne"], ingredientTags: ["Retinol"], skinTypes: [] } }),
      { concerns: ["Acne"], keyActives: ["Retinol"], skinType: "Dry" });
    assert.deepEqual(facts({ attributes: { keyIngredients: ["zinc"], skinTypes: ["oily"] } }), { concerns: undefined, keyActives: ["zinc"], skinType: "oily" });
  });
  test("bounded: at most 12 entries, long sentences dropped", () => {
    const many20 = Array.from({ length: 20 }, (_, i) => `c${i}`);
    assert.equal(facts({ concerns: ["x".repeat(61), ...many20] }).concerns!.length, 12);
    assert.equal(facts({ keyActives: "y".repeat(500) }).keyActives, undefined);
  });
  test("the version changes when only the facts do, and a delta carries them", () => {
    const s1 = snapshotOf(many(2));
    const changed = [doc(1, { concerns: "Acne" }), doc(2)];
    const s2 = snapshotOf(changed);
    assert.notEqual(s1.version, s2.version);
    assert.deepEqual(pageOf(s2, { includeV2: false }, T0).items[0].concerns, ["Acne"]);
  });
});

describe("pagination", () => {
  const snap = snapshotOf(many(450));
  test("pages of <= 200 cover every row once, in a stable id order", () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = pageOf(snap, { cursor, limit: 500, includeV2: false }, T0);
      assert.ok(page.items.length <= MAX_LIMIT);
      seen.push(...ids(page.items));
      cursor = page.nextCursor;
      pages++;
    } while (cursor);
    assert.equal(pages, 3);
    assert.equal(seen.length, 450);
    assert.deepEqual(seen, [...seen].sort());
    assert.equal(new Set(seen).size, 450);
  });
  test("a cursor stays valid after a rebuild that adds products", () => {
    const first = pageOf(snap, { limit: 100, includeV2: false }, T0);
    const grown = buildFull([...many(450), doc(9000)], snap, T0 + 1);
    const next = pageOf(grown, { cursor: first.nextCursor, limit: 100, includeV2: false }, T0);
    assert.equal(next.items[0].id, "p00101");
  });
  test("a page is cut at the byte cap", () => {
    const fat = many(300).map((d) => ({ ...d, data: { ...d.data, productName: "N".repeat(3000) } }));
    const page = pageOf(snapshotOf(fat), { limit: 200, includeV2: false }, T0);
    assert.ok(JSON.stringify(page.items).length <= MAX_PAGE_BYTES + 4000);
    assert.ok(page.items.length < 200 && page.nextCursor);
  });
  test("bad cursor, limit and since are 400s", async () => {
    const { source } = fakeSource(many(3));
    const cache = createFeedCache({ source, now: () => T0 });
    const ask = (qs: string) => handleFeed(cache, { query: new URLSearchParams(qs), header: () => null, includeV2Env: false, now: T0 });
    assert.equal((await ask("cursor=%24%24")).status, 400);
    assert.equal((await ask("limit=0")).status, 400);
    assert.equal((await ask("limit=abc")).status, 400);
    assert.equal((await ask("since=notadate")).status, 400);
    assert.equal((await ask(`cursor=${encodeCursor("p00001")}&limit=9999`)).status, 200);
  });
});

describe("delta (since)", () => {
  test("returns only products updated after the time, plus removed ids", async () => {
    const t = { now: T0 + 100_000 };
    const since0 = T0 + 100_000;
    const { state, source } = fakeSource(many(10));
    const cache = createFeedCache({ source, now: () => t.now });
    const s1 = (await cache.get())!;
    assert.equal(s1.rows.length, 10);
    state.docs = state.docs.map((d) =>
      d.id === "p00003" ? { ...d, data: { ...d.data, brandPrice: 999, updatedAt: iso(T0 + 100_500) } }
      : d.id === "p00004" ? { ...d, data: { ...d.data, status: "DRAFT", updatedAt: iso(T0 + 100_501) } } : d);
    t.now += 6 * 60_000;
    const s2 = (await cache.get())!;
    const page = pageOf(s2, { since: since0, includeV2: false }, t.now);
    assert.deepEqual(ids(page.items), ["p00003"]);
    assert.equal(page.items[0].price, 999);
    assert.deepEqual(page.removed, ["p00004"]);
    assert.equal(page.full, false);
    assert.equal(state.fullCalls, 1);
    assert.equal(state.unlistedCalls, 1); // at start: last week's removals
    assert.equal(state.deltaCalls, 1); // this delta
    // A client that is up to date gets nothing.
    assert.equal(pageOf(s2, { since: page.serverTime, includeV2: false }, t.now).items.length, 0);
  });
  test("a since older than the removals we remember gets the whole catalogue (full)", () => {
    const s = snapshotOf(many(5)); // built without a recent-changes read: horizon is its build time
    const page = pageOf(s, { since: 1, includeV2: false }, T0);
    assert.equal(page.full, true);
    assert.equal(page.items.length, 5);
  });
  test("a fresh instance also learns last week's removals, so an older since still gets a delta", async () => {
    const draft = doc(4, { status: "DRAFT", updatedAt: iso(T0 + 5_000) });
    const { source } = fakeSource([...many(3), draft]);
    const cache = createFeedCache({ source, now: () => T0 + 10_000 });
    const s = (await cache.get())!;
    const page = pageOf(s, { since: T0 + 1_000, includeV2: false }, T0 + 10_000);
    assert.equal(page.full, false);
    assert.deepEqual(page.removed, [draft.id]);
  });
  test("a full rebuild turns vanished products into removals", () => {
    const s1 = snapshotOf(many(5), T0 + 1000);
    const s2 = buildFull(many(5).slice(0, 4), s1, T0 + 2000);
    assert.deepEqual(pageOf(s2, { since: T0 + 1500, includeV2: false }, T0).removed, ["p00005"]);
  });
});

describe("cache: single flight, interval, stale on error", () => {
  test("concurrent requests share one rebuild", async () => {
    const { state, source } = fakeSource(many(20));
    state.delayMs = 20;
    const cache = createFeedCache({ source, now: () => T0 });
    const all = await Promise.all(Array.from({ length: 50 }, () => cache.get()));
    assert.equal(state.fullCalls, 1);
    assert.ok(all.every((s) => s === all[0]));
  });
  test("at most one rebuild per 5 minutes however much traffic", async () => {
    const t = { now: T0 };
    const { state, source } = fakeSource(many(5));
    const cache = createFeedCache({ source, now: () => t.now });
    for (let i = 0; i < 500; i++) { await cache.get(); t.now += 500; } // 250 s
    assert.equal(state.fullCalls + state.deltaCalls + state.unlistedCalls, 2); // the first build: full + last week's removals
    t.now += 60_000;
    await cache.get();
    assert.equal(state.fullCalls, 1);
    assert.equal(state.deltaCalls, 1); // the second rebuild is a delta, not a full read
  });
  test("a full read is repeated only every 6 hours", async () => {
    const t = { now: T0 };
    const { state, source } = fakeSource(many(5));
    const cache = createFeedCache({ source, now: () => t.now });
    for (let i = 0; i < 80; i++) { await cache.get(); t.now += 5 * 60_000 + 1; } // ~6.7 h
    assert.equal(state.fullCalls, 2);
  });
  test("on a Firestore error the last good snapshot is served and the database is not hammered", async () => {
    const t = { now: T0 };
    const { state, source } = fakeSource(many(5));
    const logs: string[] = [];
    const cache = createFeedCache({ source, now: () => t.now, log: (m) => logs.push(m) });
    const good = (await cache.get())!;
    state.fail = true;
    t.now += 6 * 60_000;
    for (let i = 0; i < 100; i++) assert.equal(await cache.get(), good);
    assert.equal(state.deltaCalls, 1, "one failed attempt, then a pause");
    assert.equal(cache.stats().failures, 1);
    assert.ok(logs[0].includes("last good snapshot"));
    t.now += 31_000;
    state.fail = false;
    const healed = (await cache.get())!;
    assert.notEqual(healed, good);
  });
  test("no snapshot and an error: null, and the route answers 503 (never 500)", async () => {
    const { state, source } = fakeSource(many(5));
    state.fail = true;
    const cache = createFeedCache({ source, now: () => T0, log: () => {} });
    const r = await handleFeed(cache, { query: new URLSearchParams(), header: () => null, includeV2Env: false, now: T0 });
    assert.equal(r.status, 503);
    assert.equal(r.headers["Retry-After"], "30");
  });
});

describe("old clients never get PUBLISHED_V2", () => {
  const raw = [doc(1), doc(2, { status: "PUBLISHED_V2" }), doc(3)];
  const run = async (qs: string, headers: Record<string, string> = {}, env = false) => {
    const { source } = fakeSource(raw);
    const cache = createFeedCache({ source, now: () => T0 });
    return handleFeed(cache, { query: new URLSearchParams(qs), header: (n) => headers[n.toLowerCase()] ?? null, includeV2Env: env, now: T0 });
  };
  const idsOf = (r: { body: unknown }) => ((r.body as { items: FeedRow[] }).items).map((i) => i.id);
  test("no flag: v2 hidden", async () => assert.deepEqual(idsOf(await run("")), ["p00001", "p00003"]));
  test("app=v2 param: v2 listed, still CDN-cacheable", async () => {
    const r = await run("app=v2");
    assert.deepEqual(idsOf(r), ["p00001", "p00002", "p00003"]);
    assert.match(r.headers["Cache-Control"], /s-maxage=300/);
  });
  test("header only: v2 listed but private (the CDN key is the URL)", async () => {
    const r = await run("", { "x-glowvai-app": "v2" });
    assert.equal(idsOf(r).length, 3);
    assert.match(r.headers["Cache-Control"], /^private/);
  });
  test("env flag lists v2 for everyone", async () => assert.equal(idsOf(await run("", {}, true)).length, 3));
  test("a delta for an old client does not leak v2 rows", async () => {
    const r = await run(`since=${T0}`);
    assert.ok(!idsOf(r).includes("p00002"));
  });
});

describe("HTTP caching", () => {
  test("public cache headers and ETag; same ETag gives 304", async () => {
    const { source } = fakeSource(many(5));
    const cache = createFeedCache({ source, now: () => T0 });
    const a = await handleFeed(cache, { query: new URLSearchParams(), header: () => null, includeV2Env: false, now: T0 });
    assert.equal(a.status, 200);
    assert.equal(a.headers["Cache-Control"], "public, max-age=0, s-maxage=300, stale-while-revalidate=3600");
    const b = await handleFeed(cache, { query: new URLSearchParams(), header: (n) => (n === "if-none-match" ? a.headers.ETag : null), includeV2Env: false, now: T0 });
    assert.equal(b.status, 304);
  });
});

describe("rate limit and route wiring", () => {
  const route = readFileSync(new URL("../../app/api/shop/catalog/feed/route.ts", import.meta.url), "utf8");
  test("per-IP limit runs first, before any snapshot work", () => {
    assert.match(route, /limitByIp\(req, "catalog-feed", 120\)/);
    assert.ok(route.indexOf("limitByIp(") < route.indexOf("handleFeed("));
  });
  test("the helper refuses the 121st request in a minute", () => {
    let last = true;
    for (let i = 0; i < 121; i++) last = memoryCheck("ip:catalog-feed:test-feed", 120, 60_000, T0).allowed;
    assert.equal(last, false);
  });
  test("the route never throws a 500 and has a kill switch", () => {
    assert.match(route, /catch \{[\s\S]*status: 503/);
    assert.match(route, /CATALOG_FEED_DISABLED/);
  });
});

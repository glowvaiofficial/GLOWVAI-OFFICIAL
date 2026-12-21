import test from "node:test";
import assert from "node:assert/strict";
import { Scheduler, enrichDoc, buildPatch } from "../content-lib.mjs";
import { splitName, sizeOf, dice, tokensOf, slugOfUrl, parseSitemap, parseRobots, robotsAllows, titleScore, rankCandidates, createBrandSiteRunner, extractProduct, BRAND_SITES } from "../brandsite-lib.mjs";

const instant = () => { const s = { t: 0 }; s.now = () => s.t; s.sleep = async (ms) => { s.t += ms; }; return s; };
const publicDns = async () => [{ address: "93.184.216.34" }];
const resp = (status, body = "", type = "text/html") => ({ status, headers: new Map([["content-type", type]]), text: async () => body });
const mkDeps = (routes) => {
  const clk = instant(); const calls = [];
  const fetch = async (url) => { calls.push(url); const r = routes[url.split("?")[0]]; return r ?? resp(404); };
  return { deps: { fetch, lookup: publicDns, sleep: clk.sleep, scheduler: new Scheduler({ now: clk.now, sleep: clk.sleep }) }, calls };
};
const SITES = { foxtale: { domain: "shop.test", kind: "shopify", sitemaps: ["https://shop.test/sitemap_products.xml"], aliases: ["foxtale"] },
  gated: { domain: "gated.test", kind: "unreachable", note: "403" } };
const sitemap = (...u) => resp(200, `<urlset>${u.map((x) => `<url><loc>${x}</loc></url>`).join("")}</urlset>`, "application/xml");
const prod = (title, body) => resp(200, JSON.stringify({ product: { title, body_html: body } }), "application/json");
const BODY = "<p>A lightweight gel moisturiser that sits comfortably under makeup and feels fresh through the day.</p><h3>How to use</h3><p>Apply a small amount on clean face morning and night.</p><h3>Ingredients</h3><p>Aqua, Glycerin, Niacinamide, Panthenol, Allantoin</p>";
const doc = (name, extra = {}) => ({ productName: name, brandKey: "foxtale", size: "50 ml", importMeta: { sourceUrl: "https://www.myntra.com/x/1/buy" }, ...extra });

test("name helpers", () => {
  assert.equal(sizeOf("Serum 1L"), "1000ml"); assert.equal(sizeOf("Cream - 200g"), "200g"); assert.equal(sizeOf("no size"), null);
  assert.deepEqual(splitName("Fit Me Fresh Tint 30 ml - Shade 05", []), { core: "fit me fresh tint", shade: "shade 05" });
  assert.equal(splitName("Foxtale Hydra Gel - 50 ml", ["foxtale"]).core, "hydra gel");
  assert.equal(dice(tokensOf("red blue green"), tokensOf("red blue pink")), 2 / 3);
  assert.equal(slugOfUrl("https://x.test/product/acne-patches/617"), "acne patches");
  assert.equal(slugOfUrl("https://x.test/a/b/healthy-renew-eye-serum/IN_84683.html"), "healthy renew eye serum");
  assert.equal(tokensOf("10% Magnesium").has("10"), true);
});
test("sitemap and robots parsing", () => {
  assert.deepEqual(parseSitemap("<urlset><url><loc>https://a/1</loc></url></urlset>"), { isIndex: false, locs: ["https://a/1"] });
  assert.equal(parseSitemap("<sitemapindex><sitemap><loc>https://a/s.xml</loc></sitemap></sitemapindex>").isIndex, true);
  const rules = parseRobots("User-agent: *\nDisallow: /search\nDisallow: /*sort_by*\nAllow: /search/ok\n");
  assert.equal(robotsAllows(rules, "/products/x"), true);
  assert.equal(robotsAllows(rules, "/search?q=1"), false);
  assert.equal(robotsAllows(rules, "/search/ok"), true);
  assert.equal(robotsAllows(rules, "/collections/a?sort_by=price"), false);
  assert.equal(robotsAllows(parseRobots("User-agent: GlowVaiCatalogueBot\nDisallow: /\nUser-agent: *\nAllow: /"), "/x"), false);
});
test("scoring: size mismatch, other shade number and unrelated titles are rejected", () => {
  const cfg = { aliases: ["foxtale"] };
  assert.ok(titleScore(doc("Foxtale Hydra Gel Moisturiser 50 ml"), cfg, "Hydra Gel Moisturiser 50 ml") >= 0.95);
  assert.ok(titleScore(doc("Hydra Gel Moisturiser 50 ml"), cfg, "Hydra Gel Moisturiser 200 ml") < 0.85);
  assert.ok(titleScore(doc("Concealer 10 ml - Almond 317"), cfg, "Concealer 308 Vanilla") < 0.85);
  assert.ok(titleScore(doc("Hydra Gel Moisturiser"), cfg, "Brightening Body Wash") < 0.5);
  const r = rankCandidates(doc("Hydra Gel Moisturiser 50 ml"), cfg, [{ url: "u1", slug: "hydra gel moisturiser" }, { url: "u2", slug: "body wash" }]);
  assert.deepEqual(r.map((x) => x.url), ["u1"]);
});
test("extractProduct: shopify json and JSON-LD page", () => {
  const p = extractProduct("shopify", JSON.stringify({ product: { title: "T", body_html: BODY } }));
  assert.equal(p.title, "T"); assert.match(p.sections.usage, /Apply a small amount/); assert.match(p.sections.ingredients, /Niacinamide/);
  const html = `<html><script type="application/ld+json">{"@type":"Product","name":"Eye Serum","description":"<p>Brightens the look of the under eye area every single morning.</p>"}</script></html>`;
  assert.equal(extractProduct("page", html, {}).title, "Eye Serum");
  assert.match(extractProduct("page", html, {}).sections.productDescription, /under eye/);
  assert.equal(extractProduct("page", "<html><h1>Not a product</h1></html>", { requireProductLd: true }), null);
});
test("runner: confident match fills fields; source, score and url are stored", async () => {
  const { deps, calls } = mkDeps({ "https://shop.test/robots.txt": resp(200, "User-agent: *\nDisallow: /cart", "text/plain"),
    "https://shop.test/sitemap_products.xml": sitemap("https://shop.test/products/hydra-gel-moisturiser", "https://shop.test/products/body-wash"),
    "https://shop.test/products/hydra-gel-moisturiser.json": prod("Hydra Gel Moisturiser", BODY) });
  const ctx = { allowFetch: true, host: new Map(), deps, rawIndex: null, brandSites: createBrandSiteRunner({ deps, sites: SITES }) };
  const d = doc("Foxtale Hydra Gel Moisturiser 50 ml");
  const res = await enrichDoc(d, ctx);
  assert.deepEqual(res.need.sort(), ["benefits", "ingredients", "productDescription", "usage"].sort());
  const patch = buildPatch(d, res, "2026-12-22T00:00:00Z");
  assert.ok(patch.data.productDescription && patch.data.usage && patch.data.ingredients);
  assert.equal(patch.data["importMeta.contentSource"], "brand-site:shop.test");
  assert.ok(patch.data["importMeta.contentMatchScore"] >= 0.85);
  assert.equal(patch.data["importMeta.contentUrl"], "https://shop.test/products/hydra-gel-moisturiser");
  assert.ok(!calls.some((u) => /myntra/.test(u)), "Myntra is never fetched");
});
test("runner: low score, ambiguity, gated and blocked hosts leave everything empty", async () => {
  const { deps } = mkDeps({ "https://shop.test/robots.txt": resp(200, "", "text/plain"),
    "https://shop.test/sitemap_products.xml": sitemap("https://shop.test/products/hydra-gel-moisturiser", "https://shop.test/products/hydra-gel-moisturiser-copy"),
    "https://shop.test/products/hydra-gel-moisturiser.json": prod("Hydra Gel Moisturiser", BODY),
    "https://shop.test/products/hydra-gel-moisturiser-copy.json": prod("Hydra Gel Moisturiser", BODY) });
  const run = createBrandSiteRunner({ deps, sites: SITES });
  assert.equal((await run.enrich(doc("Hydra Gel Moisturiser 50 ml"))).reason, "ambiguous");
  assert.equal((await run.enrich(doc("Completely Different Lip Tint"))).status, "no_match");
  assert.equal((await run.enrich({ productName: "x", brandKey: "gated" })).status, "unreachable");
  assert.equal((await run.enrich({ productName: "x", brandKey: "nobrand" })).status, "no_adapter");
  const b = mkDeps({ "https://shop.test/robots.txt": resp(200, "", "text/plain"), "https://shop.test/sitemap_products.xml": resp(403) });
  const r2 = createBrandSiteRunner({ deps: b.deps, sites: SITES });
  assert.equal((await r2.enrich(doc("Hydra Gel"))).status, "blocked");
  const before = b.calls.length; await r2.enrich(doc("Hydra Gel")); assert.equal(b.calls.length, before, "a blocked host is not asked again");
});
test("runner: robots disallow is honoured", async () => {
  const { deps, calls } = mkDeps({ "https://shop.test/robots.txt": resp(200, "User-agent: *\nDisallow: /", "text/plain") });
  const r = await createBrandSiteRunner({ deps, sites: SITES }).enrich(doc("Hydra Gel"));
  assert.equal(r.status, "error");
  assert.deepEqual(calls, ["https://shop.test/robots.txt"]);
});
test("big-brand adapters are configured", () => {
  for (const k of ["mac", "maybelline", "loreal", "plix", "foxtale", "wella professionals", "vlcc", "cetaphil", "streax", "bodywise", "sebamed", "matrix"]) assert.ok(BRAND_SITES[k], k);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import {
  Scheduler, capText, decodeEntities, classifyHeading, htmlToBlocks, extractSections, extractStructured, isEmptyField, missingFields, benefitsToString,
  shopifyHandle, buildRawIndex, lookupRaw, fetchText, enrichDoc, buildPatch, primarySource, interleaveByBrand, newCoverage, recordCoverage, coverageMarkdown, CAPS,
} from "../content-lib.mjs";
import { parseArgs, selectDocs, runContent } from "../content.mjs";

const fx = (n) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", n), "utf8");
const instant = () => { const s = { t: 0 }; s.now = () => s.t; s.sleep = async (ms) => { s.t += ms; }; return s; };
const sched = (clk = instant()) => new Scheduler({ now: clk.now, sleep: clk.sleep });
const publicDns = async () => [{ address: "93.184.216.34" }];
const resp = (status, body = "", type = "text/html", headers = {}) => ({ status, headers: new Map(Object.entries({ "content-type": type, ...headers })), text: async () => body });

test("text helpers: entities and caps", () => {
  assert.equal(decodeEntities("A &amp; B &#8217; &#x41; &nbsp;&unknown;"), "A & B ’ A  &unknown;");
  const long = "Sentence one is here. ".repeat(100);
  const c = capText(long, 100);
  assert.ok(c.length <= 100 && c.endsWith("."));
  assert.equal(capText("short", 100), "short");
  assert.ok(capText("word ".repeat(100), 50).length <= 50);
});

test("heading classification", () => {
  assert.equal(classifyHeading("How To Use:"), "usage");
  assert.equal(classifyHeading("Directions for Use"), "usage");
  assert.equal(classifyHeading("Ingredients"), "ingredients");
  assert.equal(classifyHeading("Key Ingredients"), "other"); // marketing actives, not the INCI list
  assert.equal(classifyHeading("Key Features"), "benefits");
  assert.equal(classifyHeading("What is it?"), "description");
  assert.equal(classifyHeading("Shades"), "other");
});

test("blocks: headings, bullets, bold-only lines; scripts and nav dropped", () => {
  const b = htmlToBlocks("<nav><h2>Menu</h2></nav><script>x()</script><h3>Hi</h3><p><strong>Key Features</strong></p><ul><li>One</li></ul><p>Text &amp; more</p>");
  assert.deepEqual(b, [{ k: "h", text: "Hi" }, { k: "h", text: "Key Features" }, { k: "li", text: "One" }, { k: "p", text: "Text & more" }]);
});

test("Shopify body_html with headings: all four fields, junk dropped, duplicate and over-long benefits removed", () => {
  const r = extractSections(fx("mars-body.html"));
  assert.match(r.productDescription, /^MARS Silky Skin Compact Powder/);
  assert.deepEqual(r.benefits, ["Velvet finish", "Blurs pores and fine lines", "Lightweight and breathable on skin"]);
  assert.equal(r.usage, "Cleanse and moisturize the skin. Pick up the powder with the puff and press gently over the face.");
  assert.equal(r.ingredients, "Mica (CI 77019), Kaolin, Titanium Dioxide (CI 77891), Polyisobutene, Squalane, Dimethicone");
  assert.ok(!JSON.stringify(r).includes("499"));
});

test("tab titles are not benefits and an actives-with-explanations section is not an INCI list", () => {
  const r = extractSections(fx("fixderma-body.html"));
  assert.deepEqual(r.benefits, []);
  assert.equal(r.ingredients, "");
  assert.match(r.productDescription, /^Fixderma Dewrav/);
  assert.equal(r.usage, "Apply a small amount to the face and massage until absorbed.");
});

test("a paragraph is never split into benefits; inline 'Label: value' lines work", () => {
  const r = extractSections(fx("paragraph-only.html"));
  assert.deepEqual(r.benefits, []);
  assert.match(r.productDescription, /^Your shampoo washes away dirt\./);
  assert.equal(r.ingredients, "Aqua, Sodium Laureth Sulfate, Glycerin, Cocamidopropyl Betaine, Parfum");
  assert.equal(r.usage, "Massage on wet hair and rinse well.");
});

test("page mode: no intro fallback; JSON-LD description; accordion titles as headings; nav and footer ignored", () => {
  const sections = extractSections(fx("page.html"), { intro: false });
  assert.equal(sections.productDescription, "");
  assert.equal(sections.usage, "Apply twice daily on clean skin.");
  assert.equal(sections.ingredients, "Water, Glycerin, Sodium Hyaluronate, Panthenol, Allantoin");
  const s = extractStructured(fx("page.html"));
  assert.match(s.productDescription, /^A lightweight gel moisturiser/);
  assert.equal(s.source, "jsonld");
});

test("caps are applied", () => {
  const html = `<h3>Description</h3><p>${"This is a fairly long sentence about the product. ".repeat(60)}</p><h3>Key Benefits</h3><ul>${Array.from({ length: 12 }, (_, i) => `<li>Benefit number ${i + 1}</li>`).join("")}</ul>`
    + `<h3>Ingredients</h3><p>${Array.from({ length: 400 }, (_, i) => `Ingredient${i}`).join(", ")}</p><h3>How to use</h3><p>${"Apply it gently on the skin. ".repeat(60)}</p>`;
  const r = extractSections(html);
  assert.ok(r.productDescription.length <= CAPS.description);
  assert.equal(r.benefits.length, CAPS.benefits);
  assert.ok(r.ingredients.length <= CAPS.ingredients && !r.ingredients.endsWith(","));
  assert.ok(r.usage.length <= CAPS.usage);
});

test("junk lines never reach a field", () => {
  const r = extractSections("<h3>Description</h3><p>Buy now and get 20% off with use code GLOW!</p><p>A genuinely useful description of a face wash that cleans without drying the skin.</p><p>Visit https://example.com for more information about us</p>");
  assert.equal(r.productDescription, "A genuinely useful description of a face wash that cleans without drying the skin.");
  const addr = extractSections("<p>Expiry Date: 36 months. Address: Some Ltd, Thane-401208, with enough words here to pass any minimum.</p>");
  assert.equal(addr.productDescription, "");
});

test("doc helpers: emptiness, handle, benefits stored as a newline string like live products", () => {
  assert.ok(isEmptyField("  ") && isEmptyField([]) && isEmptyField(undefined) && !isEmptyField("x"));
  assert.deepEqual(missingFields({ productDescription: "x", benefits: "", ingredients: undefined, usage: " " }), ["benefits", "ingredients", "usage"]);
  assert.equal(benefitsToString(["a", "b"]), "a\nb");
  assert.equal(shopifyHandle("https://x.com/products/My-Gel?variant=1"), "my-gel");
  assert.equal(shopifyHandle("https://www.myntra.com/Eyeliner/Maybelline/9747207/buy"), null);
});

test("raw index: host from file name, www ignored, feeds without products skipped", () => {
  const idx = buildRawIndex([{ name: "www.dalba.com-1.json", json: { products: [{ handle: "Gel", body_html: "<p>x</p>" }] } }, { name: "myapi-mac-1.json", json: { responseType: "x" } }]);
  assert.equal(idx.size, 1);
  assert.ok(lookupRaw(idx, "https://dalba.com/products/gel?v=1"));
  assert.equal(lookupRaw(idx, "https://dalba.com/products/other"), null);
});

test("fetchText: refuses private targets, maps 404/403, follows a safe redirect, retries 500", async () => {
  const clk = instant();
  const d = (fetch) => ({ fetch, scheduler: sched(clk), lookup: publicDns, sleep: clk.sleep });
  assert.equal((await fetchText("http://127.0.0.1/a", d(async () => { throw new Error("no"); }))).status, "invalid");
  assert.equal((await fetchText("https://shop.example.com/a", { ...d(null), lookup: async () => [{ address: "10.0.0.2" }] })).reason, "resolves_to_private_address");
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => resp(404)))).status, "missing");
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => resp(403)))).status, "blocked");
  const calls = [];
  const redir = await fetchText("https://shop.example.com/a", d(async (u) => { calls.push(u); return calls.length === 1 ? resp(301, "", "text/html", { location: "/b" }) : resp(200, "<p>ok</p>"); }));
  assert.deepEqual([redir.status, calls[1]], ["ok", "https://shop.example.com/b"]);
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => resp(302, "", "text/html", { location: "http://169.254.169.254/" })))).status, "invalid");
  let n = 0;
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => (++n < 3 ? resp(500) : resp(200, "fine"))))).status, "ok");
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => resp(200, "x", "image/png")))).status, "invalid");
  assert.equal((await fetchText("https://shop.example.com/a", d(async () => resp(200, "x".repeat(50), "text/html", { "content-length": "99999999" })))).reason, "too_large");
});

test("fetchText: 1 request/second/host and the polite User-Agent", async () => {
  const clk = instant();
  const seen = [];
  const fetch = async (u, init) => { seen.push([clk.t, init.headers["User-Agent"]]); return resp(200, "ok"); };
  const deps = { fetch, scheduler: sched(clk), lookup: publicDns, sleep: clk.sleep };
  await fetchText("https://a.example.com/1", deps); await fetchText("https://a.example.com/2", deps);
  assert.ok(seen[1][0] - seen[0][0] >= 1000);
  assert.match(seen[0][1], /^GlowVaiCatalogueBot/);
});

const doc = (extra = {}) => ({ state: "STAGED", brandName: "Dalba", productName: "Gel", importMeta: { sourceUrl: "https://dalba.com/products/gel" }, ...extra });
const mkCtx = (fetch, rawIndex = new Map(), allowFetch = true) => { const clk = instant(); return { rawIndex, allowFetch, host: new Map(), deps: { fetch, scheduler: sched(clk), lookup: publicDns, sleep: clk.sleep } }; };

test("enrichDoc: raw feed first, then .json, then page; only still-missing fields are looked for", async () => {
  const raw = buildRawIndex([{ name: "dalba.com-1.json", json: { products: [{ handle: "gel", body_html: fx("fixderma-body.html") }] } }]);
  const urls = [];
  const fetch = async (u) => { urls.push(u); return u.endsWith(".json") ? resp(200, fx("product.json"), "application/json") : resp(200, fx("page.html")); };
  const r = await enrichDoc(doc(), mkCtx(fetch, raw));
  assert.equal(r.sources.productDescription, "raw-feed");
  assert.equal(r.sources.usage, "raw-feed");
  assert.equal(r.sources.benefits, "shopify-json");
  assert.equal(r.sources.ingredients, "html");
  assert.deepEqual(urls, ["https://dalba.com/products/gel.json", "https://dalba.com/products/gel"]);
});

test("enrichDoc: no network when not allowed; nothing is invented when nothing is found", async () => {
  const r = await enrichDoc(doc(), mkCtx(async () => { throw new Error("must not fetch"); }, new Map(), false));
  assert.deepEqual(r.found, { productDescription: "", benefits: [], ingredients: "", usage: "" });
  const empty = await enrichDoc(doc(), mkCtx(async (u) => (u.endsWith(".json") ? resp(404) : resp(200, "<html><body><p>hi</p></body></html>"))));
  assert.equal(buildPatch(doc(), empty, "T").data, null);
  assert.deepEqual(buildPatch(doc(), empty, "T").missing, ["productDescription", "benefits", "ingredients", "usage"]);
});

test("enrichDoc: a host that blocks us is abandoned after a few failures", async () => {
  const ctx = mkCtx(async () => resp(403));
  let calls = 0;
  ctx.deps.fetch = async () => { calls++; return resp(403); };
  for (let i = 0; i < 12; i++) await enrichDoc(doc({ importMeta: { sourceUrl: `https://dalba.com/products/p${i}` } }), ctx);
  assert.ok(calls < 24, `stopped asking, made ${calls} calls`);
});

test("buildPatch: never overwrites a field that already has content; records source, time and what is missing", async () => {
  const d = doc({ productDescription: "Edited by an admin", usage: "" });
  const r = await enrichDoc(d, mkCtx(async () => { throw new Error("x"); }, buildRawIndex([{ name: "dalba.com-1.json", json: { products: [{ handle: "gel", body_html: fx("mars-body.html") }] } }])));
  assert.ok(!r.need.includes("productDescription"));
  const p = buildPatch(d, r, "2026-12-22T00:00:00Z");
  assert.equal(p.data.productDescription, undefined);
  assert.equal(p.data.benefits, "Velvet finish\nBlurs pores and fine lines\nLightweight and breathable on skin");
  assert.equal(typeof p.data.ingredients, "string");
  assert.equal(p.data["importMeta.contentSource"], "raw-feed");
  assert.equal(p.data["importMeta.contentAt"], "2026-12-22T00:00:00Z");
  assert.deepEqual(p.data["importMeta.contentSources"], { benefits: "raw-feed", ingredients: "raw-feed", usage: "raw-feed" });
  // a racing edit: the field filled meanwhile is dropped at patch time
  const raced = buildPatch({ ...d, benefits: "admin typed this" }, r, "T");
  assert.equal(raced.data.benefits, undefined);
});

test("primarySource: the source that gave most fields", () => {
  assert.equal(primarySource({ a: "html", b: "raw-feed", c: "html" }), "html");
  assert.equal(primarySource({}), "");
});

test("selectDocs / runContent: STAGED only, skips tried docs, spreads across brands, limit; writes with precondition and counts conflicts", async () => {
  const mk = (id, brand, extra = {}) => ({ id, updateTime: `t-${id}`, data: doc({ brandName: brand, ...extra }) });
  const docs = [mk("a1", "A"), mk("a2", "A"), mk("b1", "B"), mk("c1", "C", { state: "PUBLISHED" }), mk("d1", "D", { importMeta: { sourceUrl: "https://dalba.com/products/gel", contentAt: "x" } }),
    mk("e1", "E", { productDescription: "x", benefits: "y", ingredients: "z", usage: "w" })];
  assert.deepEqual(selectDocs(docs, {}).map((d) => d.id), ["a1", "b1", "a2"]);
  assert.deepEqual(selectDocs(docs, { limit: 2 }).map((d) => d.id), ["a1", "b1"]);
  assert.deepEqual(selectDocs(docs, { retry: true }).map((d) => d.id), ["a1", "d1", "b1", "a2"].sort((x, y) => ["a1", "b1", "d1", "a2"].indexOf(x) - ["a1", "b1", "d1", "a2"].indexOf(y)));
  const raw = buildRawIndex([{ name: "dalba.com-1.json", json: { products: [{ handle: "gel", body_html: fx("mars-body.html") }] } }]);
  const writes = [];
  const store = { update: async (id, data, t) => { writes.push({ id, data, t }); if (id === "b1") { const e = new Error("FAILED_PRECONDITION"); e.code = 9; throw e; } } };
  const dry = await runContent(docs, mkCtx(null, raw, false), { limit: 3 }, store);
  assert.equal(writes.length, 0);
  assert.equal(dry.counts.selected, 3);
  const applied = await runContent(docs, mkCtx(null, raw, false), { apply: true, limit: 3 }, store);
  assert.deepEqual(writes.map((w) => [w.id, w.t]), [["a1", "t-a1"], ["b1", "t-b1"], ["a2", "t-a2"]]);
  assert.equal(applied.counts.conflicts, 1);
  assert.equal(applied.counts.wrote, 2);
  assert.ok(writes.every((w) => Object.keys(w.data).every((k) => ["productDescription", "benefits", "ingredients", "usage"].includes(k) || k.startsWith("importMeta."))));
});

test("runContent: a blocked/failed fetch leaves no 'tried' marker, a definite miss does", async () => {
  const writes = [];
  const store = { update: async (id, data) => void writes.push([id, data]) };
  const mk = (id, url) => ({ id, updateTime: "t", data: { state: "STAGED", brandName: "B" + id, productName: id, importMeta: { sourceUrl: url } } });
  const docs = [mk("blocked", "https://one.example.com/products/a"), mk("miss", "https://two.example.com/products/b")];
  const fetch = async (u) => (u.includes("one.example") ? resp(403) : u.endsWith(".json") ? resp(404) : resp(200, "<html><body><p>hi</p></body></html>"));
  const out = await runContent(docs, mkCtx(fetch), { apply: true }, store);
  assert.deepEqual(writes.map((w) => w[0]), ["miss"]);
  assert.equal(writes[0][1]["importMeta.contentSource"], "none");
  assert.equal(out.counts.skippedTransient, 1);
});

test("coverage report and brand interleave", () => {
  const cov = newCoverage();
  recordCoverage(cov, { brandName: "A" }, { sources: { usage: "html" }, errors: ["html:http_403"] }, { filled: ["usage"], missing: ["benefits"] });
  const md = coverageMarkdown(cov, "T");
  assert.match(md, /\| A \| 1 \| 0\/0 \(-\) \| 0\/1 \(0%\) \| 0\/0 \(-\) \| 1\/1 \(100%\)/);
  assert.match(md, /html:http_403: 1/);
  assert.deepEqual(interleaveByBrand([{ brandName: "A", i: 1 }, { brandName: "A", i: 2 }, { brandName: "B", i: 3 }]).map((d) => d.i), [1, 3, 2]);
});

test("CLI args", () => {
  assert.deepEqual(parseArgs(["--apply", "--project", "p", "--batch", "b", "--limit", "40"]), { apply: true, fetch: false, retry: false, brandSites: false, rawDirs: [], project: "p", batch: "b", limit: 40 });
  assert.throws(() => parseArgs(["--wat"]));
});

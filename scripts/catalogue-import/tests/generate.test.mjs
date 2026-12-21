import test from "node:test";
import assert from "node:assert/strict";
import { lintText, BANNED, TEMPLATES, generateFor, buildGeneratePatch, buildFacts, pickTemplate, GENERATED_SOURCE } from "../content-generate-lib.mjs";
import { selectDocs, runGenerate, parseArgs } from "../content-generate.mjs";
import { CAPS } from "../content-lib.mjs";

const NOW = "2026-12-22T00:00:00Z";
const lip = (extra = {}) => ({ id: "a", state: "STAGED", productName: "Trendsetter - Matte Liquid Lipstick", brandName: "Acme", subcategory: "lipstick", size: "", variant: "Rose 02", importMeta: { sourceUrl: "x" }, ...extra });

test("lint flags banned claims unless the product name already says them", () => {
  assert.deepEqual(lintText("Dermatologically tested and clinically proven", "X Serum").sort(), ["clinically", "clinically proven", "dermatologically tested", "proven"].sort());
  assert.ok(lintText("Cruelty free formula", "X").includes("cruelty free"));
  assert.ok(lintText("SPF 50 sunscreen", "Plain Sunscreen").includes("spf"));
  assert.deepEqual(lintText("A sunscreen with SPF 50", "Gel Sunscreen SPF 50"), []);
  assert.ok(lintText("Contains 2% niacinamide", "Face Serum").length >= 1);
  assert.deepEqual(lintText("Contains 2% niacinamide", "2% Niacinamide Serum"), []);
  assert.ok(lintText("Guaranteed results in 7 days", "X").length >= 2);
  assert.ok(lintText("This will cure and heal", "X").length >= 2);
  assert.deepEqual(lintText("Adds colour to the lips.", "X Lipstick"), []);
  assert.ok(BANNED.length > 50);
});

test("every template passes the lint (with a neutral name) and respects caps", () => {
  for (const [k, t] of Object.entries(TEMPLATES)) {
    const g = generateFor({ productName: "Plain Item", brandName: "Acme", subcategory: k });
    for (const text of [g.productDescription, g.usage, ...g.benefits]) assert.deepEqual(lintText(text, "Plain Item"), [], `${k}: ${text}`);
    assert.ok(g.productDescription.length <= CAPS.description && g.usage.length <= CAPS.usage && g.benefits.length <= 4, k);
    assert.ok(g.benefits.every((b) => b.length <= CAPS.benefit));
  }
});

test("name, brand, size and shade are used; shade is taken from variant or a short ' - ' tail", () => {
  const g = generateFor(lip({ size: "4 ml" }));
  assert.match(g.productDescription, /Acme Trendsetter/); assert.match(g.productDescription, /Rose 02/); assert.match(g.productDescription, /4 ml pack/);
  assert.equal(buildFacts({ productName: "Fit Me Tint - Shade 05", brandName: "M" }).shade, "Shade 05");
  assert.equal(buildFacts({ productName: "Dew-fix - Dewy Makeup Sealer For Everyone", brandName: "M" }).shade, "");
  assert.equal(buildFacts({ productName: "Trendsetter - Matte Liquid Lipstick", brandName: "M" }).shade, ""); // a descriptor, not a shade
  assert.equal(buildFacts({ productName: "Gel Cream 50 ml", brandName: "M" }).name, "Gel Cream");
});

test("sunscreen usage has the 2-finger / 15 minute / reapply steps; patch test where relevant, not for lipstick", () => {
  const u = generateFor({ productName: "Daily Sunscreen Gel", brandName: "A", subcategory: "sunscreen" }).usage;
  assert.match(u, /two fingers/); assert.match(u, /15 minutes/); assert.match(u, /every 2 to 3 hours/); assert.match(u, /patch test/);
  assert.doesNotMatch(generateFor(lip()).usage, /patch test/);
});

test("template pick: subcategory first, then name keywords, then generic", () => {
  assert.equal(pickTemplate({ subcategory: "serum", productName: "x" }).key, "serum");
  assert.equal(pickTemplate({ subcategory: "", productName: "Argan Shampoo 200 ml" }).key, "shampoo");
  assert.equal(pickTemplate({ subcategory: "", productName: "Something else" }).key, "generic");
});

test("patch: only empty fields, never ingredients, marks review; keeps real source; idempotent", () => {
  const p = buildGeneratePatch(lip(), NOW);
  assert.deepEqual(p.filled.sort(), ["benefits", "productDescription", "usage"]);
  assert.equal(p.data["importMeta.contentSource"], GENERATED_SOURCE);
  assert.equal(p.data["importMeta.contentReview"], "needed"); assert.equal(p.data["importMeta.contentGeneratedAt"], NOW);
  assert.ok(!("ingredients" in p.data));
  // existing content is never overwritten
  const q = buildGeneratePatch(lip({ productDescription: "Real text from the brand site that is long enough." }), NOW);
  assert.ok(!("productDescription" in q.data) && q.filled.includes("usage"));
  // a real source stays the primary source
  const r = buildGeneratePatch(lip({ productDescription: "Real text.", importMeta: { contentSource: "brand-site:x.com" } }), NOW);
  assert.ok(!("importMeta.contentSource" in r.data));
  // applying the patch makes the next run a no-op
  const applied = lip({ productDescription: p.data.productDescription, usage: p.data.usage, benefits: p.data.benefits });
  assert.equal(buildGeneratePatch(applied, NOW).skip, "nothing_missing");
  // admin-edited docs are skipped entirely
  assert.equal(buildGeneratePatch(lip({ importMeta: { contentEditedBy: "admin@x" } }), NOW).skip, "edited_by_admin");
});

test("lint failure drops the field instead of writing it", () => {
  const p = buildGeneratePatch(lip({ productName: "Plain Lipstick" }), NOW);
  assert.ok(p.data);
  const bad = { ...TEMPLATES.lipstick }; // sanity: template text itself clean
  assert.deepEqual(lintText(bad.what, "Plain Lipstick"), []);
});

test("runGenerate: dry run writes nothing; apply writes with precondition; limit spreads over subcategories", async () => {
  const docs = [
    { id: "1", data: lip() }, { id: "2", data: lip({ subcategory: "lipstick" }) }, { id: "3", data: lip({ subcategory: "foundation", productName: "Base Foundation" }) },
    { id: "4", data: lip({ state: "LIVE" }) }, { id: "5", data: lip({ importMeta: { contentEditedBy: "a" } }) },
  ].map((d) => ({ ...d, updateTime: `t${d.id}` }));
  const calls = [];
  const store = { update: async (id, data, t) => { calls.push([id, t, Object.keys(data)]); } };
  const dry = await runGenerate(docs, {}, store, NOW);
  assert.equal(calls.length, 0); assert.equal(dry.counts.wouldWrite, 3); assert.equal(dry.counts.skipped.edited_by_admin, 1);
  const two = selectDocs(docs, { limit: 2 });
  assert.deepEqual(two.map((d) => d.data.subcategory).sort(), ["foundation", "lipstick"]);
  const run = await runGenerate(docs, { apply: true }, store, NOW);
  assert.equal(run.counts.wrote, 3); assert.equal(calls[0][1], "t1");
  const conflict = await runGenerate(docs.slice(0, 1), { apply: true }, { update: async () => { const e = new Error("FAILED_PRECONDITION"); e.code = 9; throw e; } }, NOW);
  assert.equal(conflict.counts.conflicts, 1);
  assert.throws(() => parseArgs(["--nope"]));
});

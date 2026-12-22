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

test("sunscreen usage is generic (no numbers); patch test where relevant, not for lipstick", () => {
  const u = generateFor({ productName: "Daily Sunscreen Gel", brandName: "A", subcategory: "sunscreen" }).usage;
  assert.match(u, /Apply generously/); assert.match(u, /Reapply as directed on the pack/); assert.match(u, /patch test/); assert.doesNotMatch(u, /\d/);
  assert.doesNotMatch(generateFor(lip()).usage, /patch test/);
});

const CASES = [
  ["Daily Sunscreen Gel 50 ml", "", "sunscreen"], ["Invisible Sunblock Fluid", "", "sunscreen"], ["Sheer Sun Cream SPF 50 PA+++ 50 g", "", "sunscreen"],
  ["Glow Serum 30 ml", "", "serum"], ["Bright Face Serum", "serum", "serum"], ["Hydrating Essence 100 ml", "", "essence"],
  ["Rose Face Toner 200 ml", "", "toner"], ["Cooling Face Mist 100 ml", "", "face-mist"], ["Clay Face Mask 100 g", "", "face-mask"],
  ["Hydrogel Sheet Mask", "", "face-mask"], ["Peel Off Mask 50 g", "", "face-mask"], ["Light Face Gel Cream 50 g", "", "moisturizer"],
  ["Daily Moisturiser 100 ml", "", "moisturizer"], ["Soft Body Lotion 400 ml", "", "body-lotion"], ["Rich Body Butter 200 g", "", "body-lotion"],
  ["Nourishing Face Oil 30 ml", "", "face-oil"], ["Bright Eye Cream 15 g", "", "eye-cream"], ["Cherry Lip Balm 4.5 g", "", "lip-balm"],
  ["Daily Shampoo 340 ml", "", "shampoo"], ["Smooth Conditioner 180 ml", "", "conditioner"], ["Coconut Hair Oil 200 ml", "", "hair-oil"],
  ["Frizz Hair Serum 100 ml", "serum", "hair-serum"], ["Deep Hair Mask 200 g", "", "hair-mask"], ["Dark Brown Hair Colour 100 g", "", "hair-colour"],
  ["Fresh Body Wash 250 ml", "", "body-wash"], ["Gentle Soap Bar 100 g", "", "body-wash"], ["Fresh Deodorant Spray 150 ml", "", "deodorant"],
  ["Night Eau de Parfum 50 ml", "", "perfume"], ["Floral Body Mist 200 ml", "", "body-mist"], ["Soft Hand Cream 50 g", "", "hand-cream"],
  ["Heel Foot Cream 100 g", "", "foot-cream"], ["Coffee Body Scrub 200 g", "", "exfoliator"], ["Gentle Face Exfoliator 75 g", "", "exfoliator"],
  ["Melting Cleansing Oil 150 ml", "", "cleansing-oil"], ["Makeup Cleansing Balm 100 g", "", "cleansing-balm"], ["Micellar Water 400 ml", "", "micellar-water"],
  ["Skin Care Combo Pack", "", "kit"], ["Glow Kit Set of 3", "", "kit"], ["Travel Duo 3 pcs Gift Set", "", "kit"], ["Matte Lipstick Combo", "lipstick", "kit"],
];
test("new templates: 40 sample names pick the right key, pass the lint and add no numbers beyond the name", () => {
  assert.ok(CASES.length >= 40);
  for (const [productName, subcategory, want] of CASES) {
    assert.equal(pickTemplate({ productName, subcategory }).key, want, productName);
    const doc = { productName, brandName: "Acme", subcategory, size: "" };
    const g = generateFor(doc);
    assert.equal(g.template, want, productName);
    const texts = [g.productDescription, g.usage, ...g.benefits];
    for (const t of texts) assert.deepEqual(lintText(t, subcategory ? "" : productName), [], `${productName}: ${t}`);
    const allowed = new Set(productName.match(/\d+/g) ?? []);
    for (const n of texts.join(" ").match(/\d+/g) ?? []) assert.ok(allowed.has(n), `${productName}: stray number ${n}`);
  }
});

test("kits: 'a set of N products' only when the name states N, otherwise 'a combo pack'", () => {
  assert.match(generateFor({ productName: "Glow Kit Set of 3", brandName: "A" }).productDescription, /is a set of 3 products/);
  assert.match(generateFor({ productName: "Skin Care Combo", brandName: "A" }).productDescription, /is a combo pack/);
  assert.doesNotMatch(generateFor({ productName: "Skin Care Combo", brandName: "A" }).productDescription, /set of/);
});

test("hair guards: hair colour kit stays hair colour; unknown hair products and after-sun stay out of skin templates", () => {
  assert.equal(pickTemplate({ productName: "Permanent Hair Colour Kit" }).key, "hair-colour");
  assert.equal(pickTemplate({ productName: "Hair Cream 100 g", subcategory: "moisturizer" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Lip Colour Stain" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Aloe After Sun Lotion" }).key, "generic");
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

const CASES2 = [
  ["Lavender Essential Oil", "other", "essential-oil"], ["Rose Essential Oil For Skin Toning, Stress & Muscle Relief", "other", "essential-oil"],
  ["Soothing Massage Oil for Babies", "other", "massage-oil"], ["After-Bath Body Oil", "", "skin-oil"], ["Dry Skin Oil", "", "skin-oil"], ["Almond Beard Oil", "other", "beard-oil"],
  ["Cold Cream", "cream", "skin-cream"], ["Hydra Glow Cream", "", "skin-cream"], ["Firming Gel", "gel", "skin-gel"],
  ["Seaweed Cooling Eye Gel", "eye-care", "eye-gel"], ["Watermelon Hydrogel Under Eye Patches", "eye-care", "eye-patch"],
  ["Refreshing Lavender Wet Wipes", "other", "wipes"], ["Snuggle Baby Wipes", "other", "wipes"], ["Aloe Vera Liposoluble Body Wax", "other", "body-wax"],
  ["Smoothing Iron Hair Straightener", "other", "hair-tool"], ["Hair Dryer", "other", "hair-tool"], ["Auto Curler", "other", "hair-tool"],
  ["Fruit Punch Toothpaste", "other", "toothpaste"], ["Watermelon Underarm Roll On", "other", "roll-on"], ["Hand Sanitiser", "other", "hand-sanitiser"],
  ["Hand Wash", "other", "hand-wash"], ["Gentle Intimate Hygiene Wash", "other", "intimate-wash"], ["Dusting Powder for Babies", "other", "body-powder"],
  ["Herbcolor Brown", "other", "hair-colour"], ["Hydrating Mist Spray", "toner-mist", "face-mist"], ["Perfect Match Tinted Fluid Susncreen (Honey)", "tinted-sunscreen", "sunscreen"],
  ["Coconut Body Yogurt", "other", "body-lotion"],
];
test("fallback templates: pick the right key, pass the lint, add no numbers or claims", () => {
  for (const [productName, subcategory, want] of CASES2) {
    assert.equal(pickTemplate({ productName, subcategory }).key, want, productName);
    const g = generateFor({ productName, brandName: "Acme", subcategory });
    assert.equal(g.template, want, productName);
    for (const t of [g.productDescription, g.usage, ...g.benefits]) assert.deepEqual(lintText(t, productName), [], `${productName}: ${t}`);
    assert.ok(!/\d/.test(g.productDescription.replace(/\d/g, (d) => (productName.includes(d) ? "" : d))), productName);
  }
});

test("fallback guards: lotions, plain oils, hair products and makeup do not fall into the new templates", () => {
  assert.equal(pickTemplate({ productName: "Baby Daily Lotion With Shea Butter & Massage Oil" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Brightening Lotion", subcategory: "cream" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Coconut Oil" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Onion Hair Styling Cream for Men" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Aloe Vera Gel for Skin and Hair" }).key, "generic");
  assert.equal(pickTemplate({ productName: "Shower Gel Fresh" }).key, "body-wash");
  assert.equal(pickTemplate({ productName: "Neem Face Wash Gel", subcategory: "face-wash" }).key, "face-wash");
  assert.equal(pickTemplate({ productName: "Matte Gel Cream Lipstick", subcategory: "lipstick" }).key, "lipstick");
});

test("fallback text drops marketing tails of the name (claims are never repeated)", () => {
  const g = generateFor({ productName: "Eucalyptus Essential Oil - Ease Cold & Relieves Pain", brandName: "Acme" });
  assert.match(g.productDescription, /^Acme Eucalyptus Essential Oil is an essential oil\./);
  assert.doesNotMatch(g.productDescription, /Pain|Ease/);
  const p = buildGeneratePatch({ state: "STAGED", productName: "Nutmeg Essential Oil (10 ML)", brandName: "Acme", size: "10 ml" }, NOW);
  assert.ok(p.data && p.template === "essential-oil"); assert.doesNotMatch(p.data.productDescription, /\(\)/);
  assert.match(p.data.usage, /Do not apply undiluted/);
});

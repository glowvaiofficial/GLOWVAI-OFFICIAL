import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, cleanName, compileRules, dedupe, docIdOf, dropReason, mrpBasis, mrpProblem, buildStagingDoc, sizeOf, validateTaxonomy, lookupFeed, indexFeedFile, OFFICIAL } from "../lib.mjs";
import { catalogMatchKey } from "../../../lib/catalog/matchKey.ts";
import { chunk, runLoad, runRollback, selectRollback, toDocument, parseArgs } from "../load.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const c = compileRules(JSON.parse(readFileSync(join(here, "..", "mapping", "rules.json"), "utf8")));
const row = (o) => ({ file: "t.xlsx", row: 2, brand: "Acme", category: "(no type listed)", name: "x", mrp: 500, note: "MRP = crossed-out price", url: "https://acme.in/products/x", ...o });

test("every subcategory in the rules table is an official one", () => {
  for (const r of c.rules) assert.ok(validateTaxonomy(r.category, r.subcategory), `${r.id}: ${r.category}/${r.subcategory}`);
  assert.deepEqual(Object.keys(OFFICIAL), ["Skincare", "Cosmetics", "Haircare", "Body Care", "Fragrances", "Personal Care"]);
});

test("classify: clear types map, junk categories fall back to the name", () => {
  assert.deepEqual(pick(classify(row({ category: "Lipstick", name: "Matte Lipstick Red" }), c)), ["Cosmetics", "Lipstick"]);
  assert.deepEqual(pick(classify(row({ category: "simple", name: "Vitamin C Face Wash 100ml" }), c)), ["Skincare", "Face Wash"]);
  assert.deepEqual(pick(classify(row({ category: "Shampoo", name: "Anti Dandruff Shampoo" }), c)), ["Haircare", ""]);
  assert.deepEqual(pick(classify(row({ category: "Lip Balm", name: "Cherry Lip Balm" }), c)), ["Skincare", "Lip Care"]);
});

test("classify: never guesses - bundles, ties and unknowns go to review", () => {
  assert.equal(classify(row({ category: "Combo", name: "Glow Combo" }), c).reason, "bundle_or_kit");
  assert.equal(classify(row({ name: "The Glow Edit" }), c).status, "review");
  const tie = classify(row({ category: "Sunscreen", name: "Lipstick" }), c);
  assert.equal(tie.status, "review");
  assert.equal(tie.reason, "conflicting_signals");
  assert.equal(classify(row({ name: "Mystery Cream" }), c).reason, "ambiguous_type");
});

test("drop rules and MRP checks", () => {
  assert.equal(dropReason(row({ category: "wk_wallet" }), c), "wallet_or_internal");
  assert.equal(dropReason(row({ name: "Gift Card 500" }), c), "gift_card");
  assert.equal(dropReason(row({ category: "Accessories", name: "Thing" }), c), "accessory_or_tool");
  assert.equal(dropReason(row({ name: "FREEBIE - Face Wash" }), c), "freebie_or_sample");
  assert.equal(dropReason(row({ category: "Lipstick", name: "Red Lipstick" }), c), null);
  assert.deepEqual(mrpProblem(row({ mrp: 0 }), c), { action: "drop", reason: "no_mrp" });
  assert.deepEqual(mrpProblem(row({ mrp: null }), c), { action: "drop", reason: "no_mrp" });
  assert.equal(mrpProblem(row({ mrp: 3 }), c).reason, "mrp_absurd_low");
  assert.equal(mrpProblem(row({ mrp: 20, note: "USD 28.0 (no India store; MRP in INR not available)" }), c).reason, "no_inr_mrp");
  assert.equal(mrpProblem(row({ mrp: 667.01 }), c).reason, "mrp_not_whole_rupees");
  assert.equal(mrpProblem(row({ mrp: 15000 }), c).reason, "mrp_very_high");
  assert.equal(mrpProblem(row({ mrp: 499 }), c), null);
  assert.equal(mrpBasis("selling price shown (no crossed-out price)"), "selling-price-only");
  assert.equal(mrpBasis("MRP = crossed-out price"), "crossed-out-price");
});

test("names, brand prefix and size", () => {
  assert.equal(cleanName("LOreal Lumi Le Blush 10g | 10g", "L'Oreal", c), "Lumi Le Blush 10g");
  assert.equal(cleanName("Dew-fix | Dewy Makeup Sealer", "Aflairza", c), "Dew-fix - Dewy Makeup Sealer");
  assert.equal(sizeOf("Serum 30 ml"), "30 ml");
  assert.equal(sizeOf("Cream 0.1 L"), "100 ml");
  assert.equal(sizeOf("Dewy Sealer"), "");
});

test("dedupe keeps the first and lists the rest; keys ignore case, punctuation and size spelling", () => {
  const items = [{ n: "Vitamin C Serum 30 ml", id: 1 }, { n: "vitamin-c serum 30ML", id: 2 }, { n: "Vitamin C Serum 50 ml", id: 3 }];
  const { kept, duplicates } = dedupe(items, (x) => catalogMatchKey({ brand: "Acme", name: x.n, variant: "", size: sizeOf(x.n) }));
  assert.deepEqual(kept.map((x) => x.id), [1, 3]);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].item.id, 2);
  assert.equal(duplicates[0].of.id, 1);
});

test("ids are deterministic from the match key", () => {
  const a = buildStagingDoc({ row: row({}), brand: "Acme", name: "Glow Serum", size: "30 ml", category: "Skincare", subcategory: "Serum", ruleId: "serum", images: [], mrpBasisValue: "x", batchId: "b1" });
  const b = buildStagingDoc({ row: row({ mrp: 600 }), brand: "ACME", name: "glow  serum", size: "30 ml", category: "Skincare", subcategory: "Serum", ruleId: "serum", images: [], mrpBasisValue: "x", batchId: "b2" });
  assert.equal(a.id, b.id);
  assert.equal(a.id, docIdOf(a.doc.matchKey));
  assert.match(a.id, /^ci_[0-9a-f]{28}$/);
  assert.equal(a.doc.status, "HIDDEN");
  assert.equal(a.doc.approvalStatus, "PENDING");
  assert.equal(a.doc.mrp, 500);
  assert.equal(a.doc.brandPrice, 500);
  assert.equal("stock" in a.doc, false);
  assert.equal("createdByVendorId" in a.doc, false);
});

test("feed lookup by handle and by Myntra id", () => {
  const idx = new Map();
  indexFeedFile(idx, "acme.in", { products: [{ handle: "Glow-Serum", images: [{ src: "https://cdn/x.jpg" }], product_type: "Serum", tags: "a, b" }] });
  indexFeedFile(idx, "foxtale", { products: [{ productId: "123", searchImage: "http://assets/x", category: "Mask" }] });
  assert.deepEqual(lookupFeed(idx, "https://acme.in/products/glow-serum?variant=1").images, ["https://cdn/x.jpg"]);
  assert.equal(lookupFeed(idx, "https://www.myntra.com/Mask/F/Name/123/buy").images[0], "https://assets/x");
  assert.equal(lookupFeed(idx, "https://acme.in/products/none"), null);
});

// ── load.mjs with an in-memory fake ──
function fakeStore(initial = {}) {
  const docs = new Map(Object.entries(initial));
  const log = { creates: [], deletes: [], batches: [] };
  return {
    docs, log,
    existingIds: async (ids) => new Set(ids.filter((i) => docs.has(i))),
    createMany: async (entries) => { log.batches.push(entries.length); for (const e of entries) { if (docs.has(e.id)) throw new Error("overwrite!"); docs.set(e.id, e.data); log.creates.push(e.id); } },
    queryByBatch: async (b) => [...docs].filter(([, d]) => d.importBatchId === b).map(([id, data]) => ({ id, data })),
    deleteMany: async (ids) => { for (const i of ids) docs.delete(i); log.deletes.push(...ids); },
  };
}
const rec = (n, extra = {}) => ({ id: `ci_${n.toString(16).padStart(28, "0")}`, productName: `P${n}`, pictures: ["https://i/x.jpg"], importMeta: { sourceUrl: "u" }, status: "PUBLISHED", approvalStatus: "APPROVED", stock: 9, ...extra });
const opts = { apply: true, batchId: "b1", nowIso: "2026-12-21T00:00:00.000Z" };

test("load: dry run writes nothing", async () => {
  const s = fakeStore();
  const r = await runLoad(s, [rec(1), rec(2)], { ...opts, apply: false });
  assert.equal(r.wouldCreate, 2);
  assert.equal(r.created, 0);
  assert.equal(s.docs.size, 0);
});

test("load: batches of 400, forced unpublished, images off by default, no stock", async () => {
  const s = fakeStore();
  const recs = Array.from({ length: 850 }, (_, i) => rec(i + 1));
  const r = await runLoad(s, recs, opts);
  assert.deepEqual(s.log.batches, [400, 400, 50]);
  assert.equal(r.created, 850);
  const d = s.docs.get(recs[0].id);
  assert.equal(d.status, "HIDDEN");
  assert.equal(d.approvalStatus, "PENDING");
  assert.deepEqual(d.pictures, []);
  assert.deepEqual(d.importMeta.imageUrls, ["https://i/x.jpg"]);
  assert.equal(d.importBatchId, "b1");
  assert.equal("stock" in d, false);
  assert.equal(toDocument(recs[0], { ...opts, withImages: true }).pictures.length, 1);
});

test("load: idempotent and create-only", async () => {
  const existing = { [rec(1).id]: { productName: "LIVE ONE", status: "PUBLISHED" } };
  const s = fakeStore(existing);
  const first = await runLoad(s, [rec(1), rec(2)], opts);
  assert.equal(first.created, 1);
  assert.equal(first.alreadyExist, 1);
  assert.equal(s.docs.get(rec(1).id).productName, "LIVE ONE");
  const second = await runLoad(s, [rec(1), rec(2)], opts);
  assert.equal(second.created, 0);
  assert.equal(second.alreadyExist, 2);
});

test("load: rejects records without an import id; counts duplicate ids in file", async () => {
  await assert.rejects(() => runLoad(fakeStore(), [{ productName: "x" }], opts));
  const r = await runLoad(fakeStore(), [rec(1), rec(1)], opts);
  assert.equal(r.duplicateIdsInFile, 1);
  assert.equal(r.created, 1);
});

test("rollback selects only this batch's still-unpublished import docs", async () => {
  const mk = (b, status, source = "catalogue-import") => ({ importBatchId: b, status, source });
  const docs = [
    { id: "a", data: mk("b1", "HIDDEN") },
    { id: "b", data: mk("b1", "PUBLISHED") },
    { id: "c", data: mk("b2", "HIDDEN") },
    { id: "d", data: { status: "HIDDEN" } },
    { id: "e", data: mk("b1", "HIDDEN", "vendor-request") },
  ];
  assert.deepEqual(selectRollback(docs, "b1"), ["a"]);
  assert.deepEqual(selectRollback(docs, ""), []);
  const s = fakeStore({ a: mk("b1", "HIDDEN"), b: mk("b1", "PUBLISHED"), c: mk("b2", "HIDDEN") });
  assert.equal((await runRollback(s, "b1", { apply: false })).deleted, 0);
  assert.equal(s.docs.size, 3);
  const r = await runRollback(s, "b1", { apply: true });
  assert.deepEqual(r, { inBatch: 2, deletable: 1, keptBecausePublished: 1, deleted: 1 });
  assert.deepEqual([...s.docs.keys()].sort(), ["b", "c"]);
});

test("args and chunking", () => {
  assert.deepEqual(parseArgs(["--file", "f", "--project", "p", "--apply", "--with-images"]), { apply: true, withImages: true, file: "f", project: "p" });
  assert.equal(parseArgs(["--rollback", "b1"]).rollback, "b1");
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

function pick(r) { return [r.category, r.subcategory]; }

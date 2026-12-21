import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ADDITIONS_FILE, REMAP_FILE, DEFAULT_CATEGORIES, MAX_CATEGORIES, MAX_SUBCATEGORIES, cleanCategories, mergeTree, readAdditions, readJson, validateMerged } from "../categories-lib.mjs";
import { planSeed, runSeed, runRollback, backupIdFor, parseArgs as seedArgs } from "../seed-category-tree.mjs";
import { compileMapping, missingTargets, planRemap, runRemap, targetFor, parseArgs as remapArgs } from "../remap-categories.mjs";
import { STATIC_CATEGORIES } from "../../../lib/catalog/options.ts";

const here = dirname(fileURLToPath(import.meta.url));
const additions = readAdditions();
const rawMapping = readJson(REMAP_FILE);
const mapping = compileMapping(rawMapping);
const seededTree = cleanCategories({ categories: mergeTree(null, additions).categories });
const clone = (v) => JSON.parse(JSON.stringify(v));

test("additions: five new nodes, valid ids, within caps, existing five untouched", () => {
  assert.deepEqual(additions.map((n) => n.id), ["Makeup", "Haircare", "BodyCare", "Fragrances", "PersonalCare"]);
  assert.deepEqual(additions.map((n) => n.label), ["Makeup", "Hair Care", "Body Care", "Fragrances", "Personal Care"]);
  const v = validateMerged(null, mergeTree(null, additions).categories);
  assert.deepEqual(v.problems, []);
  assert.ok(v.tree.length <= MAX_CATEGORIES && v.tree.every((c) => c.subcategories.length <= MAX_SUBCATEGORIES));
  assert.deepEqual(v.tree.slice(0, 5), DEFAULT_CATEGORIES.map((c) => ({ ...c })));
});

test("additions: subcategory labels come from the official lists in lib/catalog/options.ts", () => {
  const cosmetics = STATIC_CATEGORIES.find((c) => c.id === "cosmetics");
  const makeup = additions.find((n) => n.id === "Makeup");
  for (const s of makeup.subcategories.filter((x) => x.id !== "other")) {
    const o = cosmetics.subcategories.find((x) => x.id === s.id);
    assert.ok(o, `${s.id} is not an official cosmetics subcategory`);
    assert.equal(s.label, o.name);
  }
  assert.equal(makeup.subcategories.at(-1).id, "other");
});

test("additions: every subcategory has at least 5 staged products (when the staging file is present)", { skip: !existsSync(join(here, "..", "out", "catalogue-staging.jsonl")) }, () => {
  const rows = readFileSync(join(here, "..", "out", "catalogue-staging.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const n = {};
  for (const r of rows) n[`${r.category}/${r.subcategory}`] = (n[`${r.category}/${r.subcategory}`] ?? 0) + 1;
  for (const s of additions.find((x) => x.id === "Makeup").subcategories.filter((x) => x.id !== "other")) assert.ok((n[`cosmetics/${s.id}`] ?? 0) >= 5, s.id);
});

test("mapping table: every target exists in the seeded tree; skincare maps onto the existing five", () => {
  assert.deepEqual(missingTargets(rawMapping, seededTree), []);
  // Not in the built-in five alone: the new nodes are required for these.
  assert.ok(missingTargets(rawMapping, cleanCategories(null)).length > 0);
  const m = rawMapping.categories.skincare.subcategories;
  assert.deepEqual(m["toner"], ["Moisturizers", "toner-mist"]);
  assert.deepEqual(m["face-wash"], ["Cleansers", "face-wash"]);
  assert.deepEqual(m["eye-cream"], ["Moisturizers", "eye-care"]);
  assert.equal(m["serum"][0], "Serums");
  assert.equal(m["sunscreen"][0], "Suncare");
  for (const s of ["acne-care", "face-mask", "lip-care"]) assert.equal(m[s][0], "Treatments");
});

const doc = (o) => ({ id: "ci_x", data: { state: "STAGED", importBatchId: "b1", productName: "Thing", category: "skincare", subcategory: "toner", categoryName: "Skincare", subcategoryName: "Toner", importMeta: {}, ...o } });

test("targetFor: official slugs go to tree ids, names follow the tree labels", () => {
  const t = targetFor(doc({}).data, mapping, seededTree);
  assert.deepEqual([t.category, t.subcategory, t.categoryName, t.subcategoryName], ["Moisturizers", "toner-mist", "Moisturizers & Creams", "Toners & mists"]);
  const lip = targetFor(doc({ category: "cosmetics", subcategory: "lipstick" }).data, mapping, seededTree);
  assert.deepEqual([lip.category, lip.subcategory, lip.categoryName], ["Makeup", "lipstick", "Makeup"]);
  const hair = targetFor(doc({ category: "haircare", subcategory: "" }).data, mapping, seededTree);
  assert.deepEqual([hair.category, hair.subcategory], ["Haircare", "other"]);
  assert.equal(targetFor(doc({ category: "body-care", subcategory: "" }).data, mapping, seededTree).category, "BodyCare");
  assert.equal(targetFor(doc({ category: "personal-care", subcategory: "" }).data, mapping, seededTree).category, "PersonalCare");
  assert.equal(targetFor(doc({ category: "fragrances", subcategory: "" }).data, mapping, seededTree).category, "Fragrances");
});

test("targetFor: name refinement only when exactly one pattern matches; unknowns are unmapped", () => {
  const s = (name) => targetFor(doc({ subcategory: "serum", productName: name }).data, mapping, seededTree);
  assert.equal(s("10% Vitamin C Face Serum").subcategory, "vitamin-c");
  assert.equal(s("Vitamin C + Niacinamide Serum").subcategory, "");
  assert.equal(s("Vitamin C + Niacinamide Serum").needsSubcategory, true);
  assert.equal(s("Glow Serum").subcategory, "");
  assert.equal(targetFor(doc({ subcategory: "sunscreen", productName: "Sun Stick SPF 50" }).data, mapping, seededTree).subcategory, "sun-stick");
  assert.equal(targetFor(doc({ subcategory: "sunscreen", productName: "Matte Sunscreen" }).data, mapping, seededTree).subcategory, "face-sunscreen");
  const u = targetFor(doc({ subcategory: "" }).data, mapping, seededTree);
  assert.equal(u.kind, "unmapped");
  assert.equal(targetFor(doc({ category: "weird" }).data, mapping, seededTree).kind, "unmapped");
  assert.equal(targetFor(doc({ category: "cosmetics", subcategory: "nail-polish" }).data, mapping, seededTree).kind, "unmapped");
});

test("planRemap: counts per node, unmapped listed, non-STAGED docs ignored", () => {
  const docs = [
    doc({ id: undefined }), { id: "a", data: doc({}).data }, { id: "b", data: doc({ category: "cosmetics", subcategory: "lipstick" }).data },
    { id: "c", data: doc({ subcategory: "" }).data }, { id: "d", data: doc({ state: "PUBLISHED" }).data },
  ];
  const r = planRemap(docs, mapping, seededTree);
  assert.equal(r.notStaged, 1);
  assert.equal(r.unmapped.length, 1);
  assert.equal(r.unmapped[0].id, "c");
  assert.equal(r.byNode.Makeup, 1);
  assert.equal(r.byNode.Moisturizers, 2);
});

function fakeRemapStore(initial, tree = seededTree) {
  const docs = new Map(Object.entries(initial).map(([id, data]) => [id, clone(data)]));
  const writes = [];
  return {
    docs, writes,
    readTree: async () => tree,
    queryBatch: async (b) => [...docs].filter(([, d]) => d.importBatchId === b).map(([id, data]) => ({ id, data: clone(data) })),
    async updateChunk(batch, updates, nowIso) {
      let updated = 0, skipped = 0;
      for (const u of updates) {
        const d = docs.get(u.id);
        if (!d || d.state !== "STAGED" || d.importBatchId !== batch) { skipped++; continue; }
        for (const [k, v] of Object.entries(u.set)) { if (k.includes(".")) { const [a, b] = k.split("."); d[a] = { ...d[a], [b]: v }; } else d[k] = v; }
        d.updatedAt = nowIso; writes.push(u.id); updated++;
      }
      return { updated, skipped };
    },
  };
}
const staged = (o) => doc(o).data;

test("remap: dry run writes nothing; apply writes only STAGED docs of the batch and keeps the originals", async () => {
  const store = fakeRemapStore({
    a: staged({ category: "skincare", subcategory: "face-wash" }), b: staged({ category: "cosmetics", subcategory: "blush" }),
    live: staged({ state: "PUBLISHED" }), other: staged({ importBatchId: "b2" }), odd: staged({ subcategory: "" }),
  });
  const before = clone([...store.docs]);
  const dry = await runRemap(store, mapping, rawMapping, { apply: false, batch: "b1" });
  assert.equal(store.writes.length, 0);
  assert.deepEqual([...store.docs], before);
  assert.equal(dry.toUpdate, 2);
  const r = await runRemap(store, mapping, rawMapping, { apply: true, batch: "b1", nowIso: "2026-12-22T00:00:00Z" });
  assert.equal(r.updated, 2);
  assert.deepEqual(store.docs.get("a").category, "Cleansers");
  assert.equal(store.docs.get("a").subcategory, "face-wash");
  assert.equal(store.docs.get("a").importMeta.officialCategory, "skincare");
  assert.equal(store.docs.get("b").category, "Makeup");
  assert.equal(store.docs.get("live").category, "skincare", "PUBLISHED doc untouched");
  assert.equal(store.docs.get("other").category, "skincare", "other batch untouched");
  assert.equal(store.docs.get("odd").category, "skincare", "unmapped left unchanged");
  assert.equal(r.unmappedCount, 1);
});

test("remap: running twice changes nothing the second time", async () => {
  const store = fakeRemapStore({ a: staged({ category: "skincare", subcategory: "toner" }), b: staged({ category: "haircare", subcategory: "" }) });
  const opts = { apply: true, batch: "b1", nowIso: "t1" };
  await runRemap(store, mapping, rawMapping, opts);
  const after1 = clone([...store.docs]);
  const second = await runRemap(store, mapping, rawMapping, { ...opts, nowIso: "t2" });
  assert.equal(second.toUpdate, 0);
  assert.equal(second.updated, 0);
  assert.equal(second.unchanged, 2);
  assert.deepEqual([...store.docs], after1);
  assert.equal(store.docs.get("a").importMeta.officialSubcategory, "toner");
});

test("remap: apply refuses while the live tree lacks the target nodes", async () => {
  const store = fakeRemapStore({ a: staged({ category: "cosmetics", subcategory: "blush" }) }, cleanCategories(null));
  await assert.rejects(() => runRemap(store, mapping, rawMapping, { apply: true, batch: "b1" }), /seed-category-tree/);
  assert.equal(store.writes.length, 0);
  const dry = await runRemap(store, mapping, rawMapping, { apply: false, batch: "b1", planTree: seededTree });
  assert.ok(dry.treeMissingTargets.length > 0);
  assert.equal(dry.byNode.Makeup, 1);
});

test("arg parsing", () => {
  assert.deepEqual(remapArgs(["--apply", "--project", "p", "--batch", "b"]), { apply: true, project: "p", batch: "b" });
  assert.deepEqual(seedArgs(["--rollback", "categories-x", "--project", "p"]), { apply: false, rollback: "categories-x", project: "p" });
});

// ── seed ──
function fakeSeedStore(initialDoc) {
  const s = { doc: initialDoc === null ? null : clone(initialDoc), backups: new Map(), writes: 0, deletes: 0, before: null };
  return Object.assign(s, {
    read: async () => ({ exists: s.doc !== null, data: s.doc === null ? null : clone(s.doc) }),
    writeBackup: async (id, d) => { if (s.backups.has(id)) throw new Error("exists"); s.backups.set(id, clone(d)); },
    readBackup: async (id) => s.backups.get(id) ?? null,
    transact: async (fn) => { await fn({ read: async () => ({ exists: s.doc !== null, data: s.doc === null ? null : clone(s.doc) }), set: (d) => { s.doc = clone(d); s.writes++; } }); if (s.before) s.before(); },
    restore: async (o) => { if (o === null) { s.doc = null; s.deletes++; } else s.doc = clone(o); },
  });
}

test("seed: dry run writes nothing and shows only additions", async () => {
  const store = fakeSeedStore(null);
  const r = await runSeed(store, additions, { apply: false });
  assert.equal(store.writes, 0);
  assert.equal(store.backups.size, 0);
  assert.equal(r.addedNodes.length, 5);
  assert.equal(r.diff.length, 5);
});

test("seed: absent doc -> backup note, then the built-in five plus the new nodes; rollback deletes it again", async () => {
  const store = fakeSeedStore(null);
  const r = await runSeed(store, additions, { apply: true, nowMs: Date.UTC(2026, 11, 22) });
  assert.equal(r.written, true);
  assert.match(r.backupId, /^categories-2026-12-22T/);
  assert.equal(store.backups.get(r.backupId).existed, false);
  assert.deepEqual(store.doc.categories.slice(0, 5), clone(DEFAULT_CATEGORIES));
  assert.equal(store.doc.categories.length, 10);
  assert.equal(store.doc.updatedBy, "catalogue-import");
  const dry = await runRollback(store, r.backupId, { apply: false });
  assert.equal(dry.done, false);
  assert.ok(store.doc);
  await runRollback(store, r.backupId, { apply: true });
  assert.equal(store.doc, null);
  await assert.rejects(() => runRollback(store, "categories-missing", { apply: true }), /No backup/);
});

test("seed: an existing admin-edited tree keeps everything; new things are appended; rollback restores byte-for-byte", async () => {
  const live = { categories: [...clone(DEFAULT_CATEGORIES).map((c) => ({ ...c, label: c.id === "Serums" ? "My Serums" : c.label })), { id: "Makeup", label: "Make-up", short: "MU", subcategories: [{ id: "lipstick", label: "Lips" }] }], updatedAt: 5, updatedBy: "admin@x" };
  const store = fakeSeedStore(live);
  const r = await runSeed(store, additions, { apply: true, nowMs: 1 });
  const cats = store.doc.categories;
  assert.equal(cats[0].label, "My Serums", "rename kept");
  const mk = cats.find((c) => c.id === "Makeup");
  assert.equal(mk.label, "Make-up", "existing node not renamed");
  assert.deepEqual(mk.subcategories[0], { id: "lipstick", label: "Lips" }, "existing sub not renamed");
  assert.ok(mk.subcategories.some((s) => s.id === "foundation"), "missing sub appended");
  assert.equal(mk.subcategories.filter((s) => s.id === "lipstick").length, 1);
  assert.equal(cats.length, 10);
  await runRollback(store, r.backupId, { apply: true });
  assert.deepEqual(store.doc, live);
});

test("seed: applying twice is a no-op (no second backup, no second write)", async () => {
  const store = fakeSeedStore(null);
  await runSeed(store, additions, { apply: true, nowMs: 1 });
  const snapshot = clone(store.doc);
  const again = await runSeed(store, additions, { apply: true, nowMs: 2 });
  assert.equal(again.noChange, true);
  assert.equal(again.written, false);
  assert.equal(store.writes, 1);
  assert.equal(store.backups.size, 1);
  assert.deepEqual(store.doc, snapshot);
});

test("seed: refuses unsafe merges and concurrent edits", async () => {
  assert.throws(() => planSeed(null, [{ id: "9bad", label: "Bad", short: "Bad", subcategories: [] }]), /not safe/);
  const many = { categories: Array.from({ length: 28 }, (_, i) => ({ id: `C${i}`, label: `C${i}`, short: `C${i}`, subcategories: [] })) };
  assert.throws(() => planSeed(many, additions), /exceeds/);
  const store = fakeSeedStore(null);
  const realTransact = store.transact;
  store.transact = async (fn) => { store.doc = { categories: clone(DEFAULT_CATEGORIES), updatedAt: 9 }; return realTransact(fn); };
  await assert.rejects(() => runSeed(store, additions, { apply: true, nowMs: 3 }), /changed while seeding/);
  assert.equal(store.writes, 0);
});

test("backup id is a sortable timestamp", () => {
  assert.equal(backupIdFor(Date.UTC(2026, 11, 22, 1, 2, 3, 4)), "categories-2026-12-22T01-02-03-004Z");
});

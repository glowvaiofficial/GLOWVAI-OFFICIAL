#!/usr/bin/env node
// Rewrites STAGED catalogImportStaging docs from the importer's official category/subcategory slugs to the live tree ids.
//   node scripts/catalogue-import/remap-categories.mjs --file out/catalogue-staging.jsonl     dry run on the local file (offline)
//   node scripts/catalogue-import/remap-categories.mjs --batch <id> --project <id>            dry run that READS Firestore
//   node scripts/catalogue-import/remap-categories.mjs --batch <id> --project <id> --apply    writes
// Rules: writes need --apply, --project and --batch. Only docs of that batch with state STAGED are touched (checked again inside the
// write transaction). Fields written: category, categoryName, subcategory, subcategoryName, importMeta.officialCategory,
// importMeta.officialSubcategory, updatedAt. The original values live in importMeta.official*; a re-run computes from them and changes nothing.
// --apply refuses when the live category tree (admin_config/categories, or the built-in five when absent) lacks a target node: run seed-category-tree.mjs first.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { REMAP_FILE, cleanCategories, mergeTree, readAdditions, readJson } from "./categories-lib.mjs";
import { chunk, readJsonl } from "./load.mjs";

export const COLLECTION = "catalogImportStaging";
const CHUNK = 200;

export function parseArgs(argv) {
  const o = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (["--file", "--project", "--batch", "--collection", "--unmapped-csv", "--mapping"].includes(a)) o[a.slice(2).replace(/-(\w)/g, (_m, c) => c.toUpperCase())] = argv[++i];
  }
  return o;
}

const str = (v) => (typeof v === "string" ? v : "");

export function compileMapping(raw) {
  const refine = {};
  for (const [k, list] of Object.entries(raw.refine ?? {})) refine[k] = list.map((r) => ({ re: new RegExp(r.pattern, "i"), to: r.to }));
  return { categories: raw.categories, refine };
}

/** Every [category, subcategory] the mapping can produce (for checking against a tree). */
export function mappingTargets(raw) {
  const out = [];
  for (const [off, c] of Object.entries(raw.categories)) for (const [sub, t] of Object.entries(c.subcategories)) out.push({ official: `${off}/${sub}`, category: t[0], subcategory: t[1] });
  for (const [k, list] of Object.entries(raw.refine ?? {})) {
    const base = raw.categories[k.split("/")[0]]?.subcategories?.[k.split("/")[1]];
    for (const r of list) out.push({ official: `${k} (refine ${r.to})`, category: base?.[0] ?? "", subcategory: r.to });
  }
  return out;
}

/** Targets that do not exist in `tree`. Empty means the mapping fits the tree. */
export function missingTargets(raw, tree) {
  const miss = [];
  for (const t of mappingTargets(raw)) {
    const node = tree.find((c) => c.id === t.category);
    if (!node) miss.push(`${t.official} -> ${t.category}`);
    else if (t.subcategory && !node.subcategories.some((s) => s.id === t.subcategory)) miss.push(`${t.official} -> ${t.category}/${t.subcategory}`);
  }
  return miss;
}

/**
 * The target for one staged doc, from its OFFICIAL values (importMeta.official* when already remapped, else category/subcategory).
 * Returns { kind: "set", category, subcategory, categoryName, subcategoryName, official, needsSubcategory, refined }
 *      or { kind: "unmapped", reason, official }.
 */
export function targetFor(data, mapping, tree) {
  const meta = data.importMeta && typeof data.importMeta === "object" ? data.importMeta : {};
  const offCat = str(meta.officialCategory) || str(data.category);
  const offSub = meta.officialCategory !== undefined ? str(meta.officialSubcategory) : str(data.subcategory);
  const official = { category: offCat, subcategory: offSub };
  const cat = mapping.categories[offCat];
  if (!cat) return { kind: "unmapped", reason: `unknown official category "${offCat}"`, official };
  const base = cat.subcategories[offSub];
  if (!base) return { kind: "unmapped", reason: `no mapping for ${offCat}/${offSub || "(none)"}`, official };
  let [category, subcategory] = base;
  let refined = false;
  const rules = mapping.refine[`${offCat}/${offSub}`];
  if (rules) {
    const name = `${str(data.productName) || str(data.name)}`;
    const hits = [...new Set(rules.filter((r) => r.re.test(name)).map((r) => r.to))];
    if (hits.length === 1) { subcategory = hits[0]; refined = true; }
  }
  const node = tree.find((c) => c.id === category);
  if (!node) return { kind: "unmapped", reason: `target ${category} is not in the tree`, official };
  const sub = subcategory ? node.subcategories.find((s) => s.id === subcategory) : null;
  if (subcategory && !sub) return { kind: "unmapped", reason: `target ${category}/${subcategory} is not in the tree`, official };
  return { kind: "set", category, subcategory, categoryName: node.label, subcategoryName: sub ? sub.label : "", official, needsSubcategory: !subcategory, refined };
}

/** What to write for a doc, or null when it already holds the target (idempotent). */
export function updateFor(data, t) {
  const meta = data.importMeta && typeof data.importMeta === "object" ? data.importMeta : {};
  const same = str(data.category) === t.category && str(data.subcategory) === t.subcategory && str(data.categoryName) === t.categoryName && str(data.subcategoryName) === t.subcategoryName
    && meta.officialCategory === t.official.category && meta.officialSubcategory === t.official.subcategory;
  if (same) return null;
  return { category: t.category, categoryName: t.categoryName, subcategory: t.subcategory, subcategoryName: t.subcategoryName, "importMeta.officialCategory": t.official.category, "importMeta.officialSubcategory": t.official.subcategory };
}

/**
 * docs: [{id, data}]. Pure planning; no writes. Returns counts and the updates.
 */
export function planRemap(docs, mapping, tree) {
  const r = { total: docs.length, notStaged: 0, unchanged: 0, toUpdate: 0, refined: 0, needsSubcategory: 0, byTarget: {}, byNode: {}, unmapped: [], updates: [] };
  for (const { id, data } of docs) {
    if (data.state !== "STAGED") { r.notStaged++; continue; }
    const t = targetFor(data, mapping, tree);
    if (t.kind === "unmapped") { r.unmapped.push({ id, name: str(data.productName) || str(data.name), category: t.official.category, subcategory: t.official.subcategory, reason: t.reason }); continue; }
    const key = `${t.category}/${t.subcategory || "(none)"}`;
    r.byTarget[key] = (r.byTarget[key] ?? 0) + 1;
    r.byNode[t.category] = (r.byNode[t.category] ?? 0) + 1;
    if (t.refined) r.refined++;
    if (t.needsSubcategory) r.needsSubcategory++;
    const up = updateFor(data, t);
    if (!up) { r.unchanged++; continue; }
    r.toUpdate++;
    r.updates.push({ id, set: up });
  }
  return r;
}

/**
 * store: { readTree() -> tree, queryBatch(batch) -> [{id,data}], updateChunk(batch, [{id,set}], nowIso) -> {updated, skipped} }
 */
export async function runRemap(store, mapping, rawMapping, opts) {
  const tree = await store.readTree();
  const missing = missingTargets(rawMapping, tree);
  if (opts.apply && missing.length) throw new Error(`Refusing: the live category tree lacks ${missing.length} target(s) (e.g. ${missing.slice(0, 3).join("; ")}). Run seed-category-tree.mjs first.`);
  // A dry run against a tree that is not seeded yet still reports, using the tree the seed would produce.
  const docs = await store.queryBatch(opts.batch);
  const plan = planRemap(docs, mapping, opts.planTree ?? tree);
  const out = { mode: opts.apply ? "APPLY" : "DRY RUN", treeMissingTargets: missing, read: plan.total, notStaged: plan.notStaged, unchanged: plan.unchanged, toUpdate: plan.toUpdate, refinedBySerumSunscreenMoisturizerName: plan.refined, needsSubcategory: plan.needsSubcategory, byNode: plan.byNode, byTarget: plan.byTarget, unmappedCount: plan.unmapped.length, unmapped: plan.unmapped, updated: 0, skippedAtWrite: 0 };
  if (opts.apply) {
    for (const part of chunk(plan.updates, CHUNK)) {
      const r = await store.updateChunk(opts.batch, part, opts.nowIso);
      out.updated += r.updated;
      out.skippedAtWrite += r.skipped;
    }
  }
  return out;
}

function localStore(file, tree) {
  const docs = readJsonl(readFileSync(file, "utf8")).map((rec) => { const { id, ...data } = rec; return { id, data: { ...data, state: "STAGED" } }; });
  return { readTree: async () => tree, queryBatch: async () => docs, updateChunk: async () => { throw new Error("local file store is read only"); } };
}

async function firestoreStore(project, collection = COLLECTION) {
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const app = initializeApp({ projectId: project, credential: applicationDefault() }, `category-remap-${Date.now()}`);
  const db = getFirestore(app);
  const col = db.collection(collection);
  return {
    async readTree() {
      const s = await db.collection("admin_config").doc("categories").get();
      return cleanCategories(s.exists ? s.data() : null);
    },
    async queryBatch(batch) {
      const snap = await col.where("importBatchId", "==", batch).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    },
    async updateChunk(batch, updates, nowIso) {
      return db.runTransaction(async (t) => {
        const snaps = await t.getAll(...updates.map((u) => col.doc(u.id)));
        let updated = 0, skipped = 0;
        snaps.forEach((s, i) => {
          const d = s.exists ? s.data() : null;
          if (!d || d.state !== "STAGED" || d.importBatchId !== batch) { skipped++; return; }
          t.update(s.ref, { ...updates[i].set, updatedAt: nowIso });
          updated++;
        });
        return { updated, skipped };
      });
    },
  };
}

export function formatReport(r) {
  const lines = [`${r.mode}${r.mode === "DRY RUN" ? " (nothing is written; add --apply --project --batch to write)" : ""}`];
  lines.push(`Read ${r.read} docs; not STAGED (ignored): ${r.notStaged}; already at target: ${r.unchanged}; to update: ${r.toUpdate}; updated: ${r.updated}; skipped at write: ${r.skippedAtWrite}`);
  if (r.treeMissingTargets.length) lines.push(`Live tree lacks ${r.treeMissingTargets.length} target(s) (seed first): ${r.treeMissingTargets.slice(0, 5).join("; ")}${r.treeMissingTargets.length > 5 ? " ..." : ""}`);
  lines.push("Per target node:");
  for (const [k, v] of Object.entries(r.byNode).sort((a, b) => b[1] - a[1])) lines.push(`  ${k}: ${v}`);
  lines.push("Per target node/subcategory:");
  for (const [k, v] of Object.entries(r.byTarget).sort()) lines.push(`  ${k}: ${v}`);
  lines.push(`Subcategory chosen from the product name: ${r.refinedBySerumSunscreenMoisturizerName}`);
  lines.push(`Still without a subcategory (admin cannot publish these until one is chosen): ${r.needsSubcategory}`);
  lines.push(`Unmapped (left unchanged): ${r.unmappedCount}`);
  for (const u of r.unmapped.slice(0, 15)) lines.push(`  ${u.id} ${u.category}/${u.subcategory || "(none)"} "${u.name.slice(0, 50)}": ${u.reason}`);
  if (r.unmappedCount > 15) lines.push(`  ... ${r.unmappedCount - 15} more (use --unmapped-csv <file>)`);
  return lines.join("\n");
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.apply && (!o.project || !o.batch)) { console.error("Refusing: --apply needs --project <firebase project id> and --batch <importBatchId>."); process.exit(2); }
  const rawMapping = readJson(o.mapping ?? REMAP_FILE);
  const mapping = compileMapping(rawMapping);
  // The tree the seed would produce (built-in five + additions): used for offline dry runs and for planning before the seed was applied.
  const seeded = cleanCategories({ categories: mergeTree(null, readAdditions()).categories });
  let store, planTree;
  if (o.project) {
    if (!o.batch) { console.error("Pass --batch <importBatchId>."); process.exit(2); }
    store = await firestoreStore(o.project, o.collection);
    planTree = o.apply ? undefined : seeded;
  } else {
    if (!o.file) { console.error("Pass --file <catalogue-staging.jsonl> (offline) or --project and --batch (reads Firestore)."); process.exit(2); }
    store = localStore(o.file, seeded);
  }
  const report = await runRemap(store, mapping, rawMapping, { apply: o.apply, batch: o.batch, planTree, nowIso: new Date().toISOString() });
  console.log(formatReport(report));
  if (o.unmappedCsv) {
    writeFileSync(o.unmappedCsv, ["id,officialCategory,officialSubcategory,reason,name", ...report.unmapped.map((u) => [u.id, u.category, u.subcategory, u.reason, JSON.stringify(u.name)].join(","))].join("\n") + "\n");
    console.log(`Unmapped list written to ${o.unmappedCsv}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

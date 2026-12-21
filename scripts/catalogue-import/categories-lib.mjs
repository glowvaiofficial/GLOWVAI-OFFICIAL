// Pure helpers shared by seed-category-tree.mjs and remap-categories.mjs. No database, no network.
// The tree rules (ids, caps, cleaning) are the shop's own: lib/shop/categories.ts is imported, not copied.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanCategories, DEFAULT_CATEGORIES, MAX_CATEGORIES, MAX_SUBCATEGORIES } from "../../lib/shop/categories.ts";

export { cleanCategories, DEFAULT_CATEGORIES, MAX_CATEGORIES, MAX_SUBCATEGORIES };

const here = dirname(fileURLToPath(import.meta.url));
export const ADDITIONS_FILE = join(here, "mapping", "category-tree-additions.json");
export const REMAP_FILE = join(here, "mapping", "category-remap.json");

export const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const clone = (v) => JSON.parse(JSON.stringify(v));
const lc = (s) => String(s ?? "").toLowerCase();

/** The nodes to append, reduced to what the tree stores: id, label, short, subcategories[{id,label}]. */
export function readAdditions(file = ADDITIONS_FILE) {
  const raw = readJson(file);
  if (!Array.isArray(raw.nodes)) throw new Error("additions file has no `nodes` list");
  return raw.nodes.map((n) => ({
    id: n.id,
    label: n.label,
    short: n.short,
    subcategories: (n.subcategories ?? []).map((s) => ({ id: s.id, label: s.label })),
  }));
}

/** What the stored document holds as raw categories: the saved list, or a copy of the built-in five when the doc is absent. */
export function baseCategories(rawDoc) {
  return Array.isArray(rawDoc?.categories) ? clone(rawDoc.categories) : clone(DEFAULT_CATEGORIES);
}

/**
 * Appends `additions` to the stored categories. Never removes, renames or reorders anything that is there:
 *  - an addition whose id (case-insensitive) already exists only appends its missing subcategories to that node;
 *  - otherwise the node is appended at the end.
 * Returns { categories, added: {nodes: [...], subcategories: [{node, id}]}, warnings }.
 */
export function mergeTree(rawDoc, additions) {
  const categories = baseCategories(rawDoc);
  const added = { nodes: [], subcategories: [] };
  const warnings = [];
  for (const add of additions) {
    const existing = categories.find((c) => lc(c?.id) === lc(add.id));
    if (!existing) {
      const sameLabel = categories.find((c) => lc(c?.label) === lc(add.label));
      if (sameLabel) warnings.push(`A category labelled "${add.label}" already exists with id "${sameLabel.id}"; "${add.id}" is still added.`);
      categories.push(clone(add));
      added.nodes.push(add.id);
      continue;
    }
    if (!Array.isArray(existing.subcategories)) existing.subcategories = [];
    const have = new Set(existing.subcategories.map((s) => lc(s?.id)));
    for (const s of add.subcategories) {
      if (have.has(lc(s.id))) continue;
      have.add(lc(s.id));
      existing.subcategories.push({ ...s });
      added.subcategories.push({ node: existing.id, id: s.id });
    }
  }
  return { categories, added, warnings };
}

/** Every node and subcategory that `before` (as the shop reads it) has must still be there, identical, in `after`. */
export function preservedProblems(before, after) {
  const problems = [];
  const idx = new Map(after.map((c) => [c.id, c]));
  for (const b of before) {
    const a = idx.get(b.id);
    if (!a) { problems.push(`node ${b.id} was removed`); continue; }
    if (a.label !== b.label || a.short !== b.short) problems.push(`node ${b.id} was renamed`);
    const subs = new Map(a.subcategories.map((s) => [s.id, s]));
    for (const s of b.subcategories) {
      const t = subs.get(s.id);
      if (!t) problems.push(`${b.id}/${s.id} was removed`);
      else if (t.label !== s.label) problems.push(`${b.id}/${s.id} was renamed`);
    }
  }
  return problems;
}

/**
 * Validates a merged categories list with the shop's cleanCategories rules: nothing may be dropped, nothing may exceed the caps.
 * Returns { ok, tree, problems } where tree is what the shop will read.
 */
export function validateMerged(rawDoc, merged) {
  const problems = [];
  if (merged.length > MAX_CATEGORIES) problems.push(`${merged.length} categories exceeds ${MAX_CATEGORIES}`);
  for (const c of merged) if ((c.subcategories ?? []).length > MAX_SUBCATEGORIES) problems.push(`${c.id} has ${c.subcategories.length} subcategories, over ${MAX_SUBCATEGORIES}`);
  const tree = cleanCategories({ categories: merged });
  const treeIds = new Set(tree.map((c) => c.id));
  for (const c of merged) {
    if (!treeIds.has(c?.id)) { problems.push(`node ${JSON.stringify(c?.id)} would be dropped by cleanCategories (bad id, label or duplicate)`); continue; }
    const node = tree.find((t) => t.id === c.id);
    const subIds = new Set(node.subcategories.map((s) => s.id));
    for (const s of c.subcategories ?? []) if (!subIds.has(s?.id)) problems.push(`${c.id}/${JSON.stringify(s?.id)} would be dropped by cleanCategories`);
  }
  const before = cleanCategories(rawDoc ?? null);
  problems.push(...preservedProblems(before, tree));
  return { ok: problems.length === 0, tree, problems };
}

/** A readable diff of two trees (by node, then subcategory). */
export function diffTrees(before, after) {
  const lines = [];
  const b = new Map(before.map((c) => [c.id, c]));
  for (const c of after) {
    const old = b.get(c.id);
    if (!old) { lines.push(`+ ${c.id} "${c.label}" (${c.subcategories.length} subcategories: ${c.subcategories.map((s) => s.id).join(", ") || "none"})`); continue; }
    const have = new Set(old.subcategories.map((s) => s.id));
    const fresh = c.subcategories.filter((s) => !have.has(s.id));
    if (fresh.length) lines.push(`~ ${c.id}: + ${fresh.map((s) => s.id).join(", ")}`);
  }
  return lines;
}

export const flatten = (tree) => tree.flatMap((c) => [[c.id, ""], ...c.subcategories.map((s) => [c.id, s.id])]);

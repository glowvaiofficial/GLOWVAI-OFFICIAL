#!/usr/bin/env node
// Builds the catalogue staging file from the two worksheets. READ-ONLY on every input; writes only under --out (default scripts/catalogue-import/out, git-ignored).
// Usage: node scripts/catalogue-import/prepare.mjs [--research <dir>] [--out <dir>] [--batch-id <id>] [--rows-json <file>]
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { catalogMatchKey } from "../../lib/catalog/matchKey.ts";
import { buildStagingDoc, classify, cleanBrand, cleanName, compileRules, dedupe, dropReason, imageUrlsOk, indexFeedFile, lookupFeed, mrpBasis, mrpProblem, sizeOf, validateTaxonomy } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const research = resolve(arg("research", "d:/Client Projects/GlowVai/brand-catalog-research"));
const outDir = resolve(arg("out", join(here, "out")));
const batchId = arg("batch-id", `catimport-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`);
const c = compileRules(JSON.parse(readFileSync(join(here, "mapping", "rules.json"), "utf8")));

function readRows() {
  const pre = arg("rows-json");
  if (pre) return JSON.parse(readFileSync(pre, "utf8"));
  const files = ["GlowVai-catalogue-COSMETICS.xlsx", "GlowVai-catalogue-SKINCARE.xlsx"].map((f) => join(research, f));
  const r = spawnSync("python", ["-I", join(here, "xlsx_to_json.py"), ...files], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`python helper failed: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

function buildFeedIndex() {
  const index = new Map();
  let files = 0;
  for (const d of ["raw", "raw2", "raw3"]) {
    const dir = join(research, d);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const json = JSON.parse(readFileSync(join(dir, f), "utf8"));
        indexFeedFile(index, f.replace(/-\d+\.json$/, "").toLowerCase(), json);
        files++;
      } catch { /* not a product feed */ }
    }
  }
  return { index, files };
}

const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const csv = (header, rows) => [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n";
const inc = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "n/a");

const rows = readRows();
const { index, files: feedFiles } = buildFeedIndex();
const dropped = [];
const candidates = [];

for (const row of rows) {
  const brand = cleanBrand(row.brand);
  const feed = lookupFeed(index, row.url) ?? {};
  const base = { file: row.file, row: row.row, brand, category: row.category, name: row.name, mrp: row.mrp, url: row.url };
  const d = dropReason(row, c);
  if (d) { dropped.push({ ...base, reason: d }); continue; }
  if (!brand || !String(row.name ?? "").trim()) { dropped.push({ ...base, reason: "missing_brand_or_name" }); continue; }
  const m = mrpProblem(row, c);
  if (m?.action === "drop") { dropped.push({ ...base, reason: m.reason }); continue; }
  const name = cleanName(row.name, brand, c);
  const size = sizeOf(row.name);
  const cls = classify(row, c, feed);
  const reasons = [];
  if (m?.action === "review") reasons.push(m.reason);
  if (cls.status === "review") reasons.push(cls.reason);
  if (cls.status === "confident" && !validateTaxonomy(cls.category, cls.subcategory)) reasons.push("invalid_taxonomy_in_rules");
  candidates.push({ base, row, brand, name, size, cls, reasons, feed });
}

const { kept: afterDedupe, duplicates } = dedupe(candidates, (x) => catalogMatchKey({ brand: x.brand, name: x.name, variant: "", size: x.size }));
const staged = [];
const review = [];
for (const x of afterDedupe) {
  if (x.reasons.length) { review.push(x); continue; }
  const images = imageUrlsOk(x.feed.images);
  const { id, doc } = buildStagingDoc({ row: x.row, brand: x.brand, name: x.name, size: x.size, category: x.cls.category, subcategory: x.cls.subcategory, ruleId: x.cls.ruleId, images, imageSource: images.length ? x.feed.source : "", mrpBasisValue: mrpBasis(x.row.note), batchId });
  staged.push({ id, ...doc });
}

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "catalogue-staging.jsonl"), staged.map((s) => JSON.stringify(s)).join("\n") + (staged.length ? "\n" : ""));
writeFileSync(join(outDir, "needs-review.csv"), csv(["reason", "suggestion", "brand", "category", "name", "mrp", "file", "row", "url"], review.map((x) => ({ reason: x.reasons.join("+"), suggestion: x.cls.suggestion ?? (x.cls.category ? `${x.cls.category}/${x.cls.subcategory || "-"}` : ""), brand: x.brand, category: x.base.category, name: x.name, mrp: x.base.mrp, file: x.base.file, row: x.base.row, url: x.base.url }))));
writeFileSync(join(outDir, "dropped.csv"), csv(["reason", "brand", "category", "name", "mrp", "file", "row", "url"], dropped));
writeFileSync(join(outDir, "duplicates.csv"), csv(["brand", "name", "mrp", "kept_name", "kept_mrp", "file", "row", "kept_row", "url"], duplicates.map((d) => ({ brand: d.item.brand, name: d.item.name, mrp: d.item.base.mrp, kept_name: d.of.name, kept_mrp: d.of.base.mrp, file: d.item.base.file, row: d.item.base.row, kept_row: d.of.base.row, url: d.item.base.url }))));

// ── Report ──
const byReason = new Map(); dropped.forEach((d) => inc(byReason, d.reason));
const byReview = new Map(); review.forEach((r) => r.reasons.forEach((x) => inc(byReview, x)));
const byCat = new Map(), bySub = new Map(), byBrand = new Map();
staged.forEach((s) => { inc(byCat, s.categoryName); inc(bySub, `${s.categoryName} / ${s.subcategoryName || "(none)"}`); inc(byBrand, s.brandName); });
const withImg = staged.filter((s) => s.pictures.length).length;
const imgSrc = new Map(); staged.forEach((s) => inc(imgSrc, s.importMeta.imageSource || "none"));
const basis = new Map(); staged.forEach((s) => inc(basis, s.importMeta.mrpBasis));
const mrps = staged.map((s) => s.mrp).sort((a, b) => a - b);
const q = (p) => mrps[Math.min(mrps.length - 1, Math.floor(p * mrps.length))];
const sum = mrps.reduce((a, b) => a + b, 0);
const unmappedCats = new Map();
review.filter((r) => r.reasons.includes("unmapped_category") || r.reasons.includes("ambiguous_type")).forEach((r) => inc(unmappedCats, String(r.base.category)));
const dupDiff = duplicates.filter((d) => Number(d.item.base.mrp) !== Number(d.of.base.mrp)).length;
const table = (pairs) => pairs.map(([k, v]) => `| ${String(k).replace(/\|/g, "/")} | ${v} |`).join("\n");

const report = `# Catalogue import report (dry run)

Batch id: \`${batchId}\`. Nothing was written to Firestore. Feed files indexed: ${feedFiles} (${index.size} products).

## Headline

| | Rows |
|---|---|
| Rows read | ${rows.length} |
| Dropped | ${dropped.length} |
| Duplicates of an earlier row (same match key) | ${duplicates.length} (${dupDiff} with a different MRP than the kept row) |
| Needs review (held out of the staging file) | ${review.length} |
| **Kept in staging file** | **${staged.length}** |

Mapped confidently: ${staged.length} of ${staged.length + review.length} non-dropped unique rows (${pct(staged.length, staged.length + review.length)}); needs review ${pct(review.length, staged.length + review.length)}.
Staged rows with at least one image URL: ${withImg} (${pct(withImg, staged.length)}). Image source: ${top(imgSrc, 5).map(([k, v]) => `${k} ${v}`).join(", ")}.

## Dropped by reason
| Reason | Rows |
|---|---|
${table(top(byReason, 50))}

## Needs review by reason (a row can have two)
| Reason | Rows |
|---|---|
${table(top(byReview, 50))}

## Kept per category
| Category | Products |
|---|---|
${table(top(byCat, 10))}

## Kept per category / subcategory
| | Products |
|---|---|
${table(top(bySub, 60))}

## Kept per brand
| Brand | Products |
|---|---|
${table(top(byBrand, 60))}

## MRP (rupees, exact as in the worksheet) of kept rows
min ${mrps[0]}, p25 ${q(0.25)}, median ${q(0.5)}, p75 ${q(0.75)}, p95 ${q(0.95)}, max ${mrps[mrps.length - 1]}, mean ${(sum / (mrps.length || 1)).toFixed(0)}.

Where the MRP came from (matters for the 75%-of-MRP payout): 
| Basis | Products |
|---|---|
${table(top(basis, 10))}

\`selling-price-only\` means the brand site showed no crossed-out price, so the number may be a selling price lower than the true MRP. Owner decision needed before these are published.

## 15 most common unmapped category strings (rows sent to review as unmapped or ambiguous)
| Category string | Rows |
|---|---|
${table(top(unmappedCats, 15))}

## Files
out/catalogue-staging.jsonl, out/needs-review.csv, out/dropped.csv, out/duplicates.csv (all git-ignored).
`;
writeFileSync(join(outDir, "import-report.md"), report);
console.log(report);

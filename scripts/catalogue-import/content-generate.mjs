#!/usr/bin/env node
// Writes SHORT, SAFE, template-based description / how-to-use / benefits for STAGED docs that are still empty after the brand-site step.
// Ingredients are never generated. Everything written is marked importMeta.contentSource="generated-template" (unless a real source already
// supplied other fields), importMeta.contentReview="needed", importMeta.contentGeneratedAt. Admin must review before it publishes.
//   Dry run (default, writes nothing):
//     node scripts/catalogue-import/content-generate.mjs --file scripts/catalogue-import/out/catalogue-staging.jsonl [--sample 5]
//     node scripts/catalogue-import/content-generate.mjs --project glowvai-38bde --batch <id> [--limit N] [--brand X] [--subcategory lipstick]
//   Apply:
//     node scripts/catalogue-import/content-generate.mjs --apply --project glowvai-38bde --batch <id> [--limit N] [--brand X] [--subcategory X]
// Safe to re-run: only empty fields are written, docs edited by an admin (importMeta.contentEditedBy) are skipped, lastUpdateTime precondition on every write.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildGeneratePatch } from "./content-generate-lib.mjs";
import { firestore, COLLECTION } from "./content.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

export function parseArgs(argv) {
  const o = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--include-published") o.includePublished = true;
    else if (["--file", "--project", "--batch", "--brand", "--subcategory", "--collection"].includes(a)) o[a.slice(2)] = argv[++i];
    else if (a === "--limit" || a === "--sample") o[a.slice(2)] = Number(argv[++i]);
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

/** STAGED only, optional brand / subcategory, spread across subcategories so a --limit shows every product type. */
export function selectDocs(docs, o) {
  let list = docs.filter((d) => d.data?.state === "STAGED" || (o.includePublished && d.data?.state === "PUBLISHED"));
  if (o.brand) list = list.filter((d) => String(d.data.brandName ?? "").toLowerCase() === o.brand.toLowerCase());
  if (o.subcategory) list = list.filter((d) => d.data.subcategory === o.subcategory);
  const groups = new Map();
  for (const d of list) { const k = d.data.subcategory ?? ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
  const lists = [...groups.values()], out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return Number.isFinite(o.limit) && o.limit > 0 ? out.slice(0, o.limit) : out;
}

/** store: { update(id, data, lastUpdateTime) } */
export async function runGenerate(docs, o, store, nowIso = new Date().toISOString()) {
  const counts = { looked: 0, wrote: 0, wouldWrite: 0, skipped: {}, conflicts: 0, writeErrors: 0 };
  const results = [];
  for (const d of selectDocs(docs, o)) {
    counts.looked++;
    const p = buildGeneratePatch(d.data, nowIso);
    if (!p.data) { counts.skipped[p.skip] = (counts.skipped[p.skip] ?? 0) + 1; continue; }
    results.push({ id: d.id, brand: d.data.brandName, name: d.data.productName, template: p.template, filled: p.filled, productDescription: p.data.productDescription, usage: p.data.usage, benefits: p.data.benefits });
    if (!o.apply) { counts.wouldWrite++; continue; }
    try { await store.update(d.id, p.data, d.updateTime); counts.wrote++; }
    catch (e) {
      if (e?.code === 9 || /precondition|FAILED_PRECONDITION/i.test(String(e?.message))) counts.conflicts++; else { counts.writeErrors++; console.error(`write failed ${d.id}: ${e?.message}`); }
    }
  }
  return { counts, results };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.apply && (!o.project || !o.batch)) { console.error("Refusing: --apply needs --project <id> and --batch <importBatchId>."); process.exit(2); }
  if (!o.file && !(o.project && o.batch)) { console.error("Pass --file <staging.jsonl> or --project <id> --batch <id>."); process.exit(2); }
  let docs, store = null;
  if (o.file) docs = readFileSync(o.file, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return { id: r.id, data: { state: "STAGED", ...r } }; });
  else { store = await firestore(o.project, o.collection ?? COLLECTION); docs = await store.byBatch(o.batch); }
  console.log(`${o.apply ? "APPLY" : "DRY RUN (nothing is written)"}. ${docs.length} docs loaded.`);
  const { counts, results } = await runGenerate(docs, o, store);
  console.log(JSON.stringify(counts));
  const outDir = join(HERE, "out"); mkdirSync(outDir, { recursive: true });
  const f = join(outDir, `generate-${o.apply ? "applied" : "dry"}-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
  writeFileSync(f, results.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const n = o.sample ?? 5;
  const pick = results.filter((_, i) => i % Math.max(1, Math.floor(results.length / n)) === 0).slice(0, n);
  for (const r of pick) console.log(`\n[${r.template}] ${r.brand} - ${r.name}\n  description: ${r.productDescription ?? "(kept existing text)"}\n  usage: ${r.usage ?? "(kept existing text)"}\n  benefits: ${String(r.benefits).replace(/\n/g, " | ")}`);
  console.log(`\nAll generated text: ${f}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

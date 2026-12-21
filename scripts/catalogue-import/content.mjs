#!/usr/bin/env node
// Fills productDescription / benefits / ingredients / usage on STAGED catalogue docs (collection catalogImportStaging).
//   Dry run (default, writes nothing):
//     node scripts/catalogue-import/content.mjs --file scripts/catalogue-import/out/catalogue-staging.jsonl [--sample 5] [--fetch]
//     node scripts/catalogue-import/content.mjs --project glowvai-38bde --batch <id> [--limit N] [--fetch]      (reads Firestore, still writes nothing)
//   Apply:
//     node scripts/catalogue-import/content.mjs --apply --project glowvai-38bde --batch <id> [--limit N] [--brand "Mamaearth"] [--retry]
// Sources, in order: raw feeds on disk (raw-feed) -> <product-url>.json (shopify-json) -> product page JSON-LD/OpenGraph (jsonld) and headings (html).
// Without --fetch / --apply only the raw feeds on disk are used. Writes only to docs in state STAGED, only fields that are empty, with a
// lastUpdateTime precondition so an admin edit made meanwhile wins. Docs already tried (importMeta.contentAt) are skipped unless --retry.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createBrandSiteRunner } from "./brandsite-lib.mjs";
import { Scheduler, buildRawIndex, enrichDoc, buildPatch, newCoverage, recordCoverage, coverageMarkdown, interleaveByBrand, missingFields } from "./content-lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_RAW = ["../../../brand-catalog-research/raw", "../../../brand-catalog-research/raw2"].map((p) => join(HERE, p));
export const COLLECTION = "catalogImportStaging";

export function parseArgs(argv) {
  const o = { apply: false, fetch: false, retry: false, brandSites: false, rawDirs: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--fetch") o.fetch = true;
    else if (a === "--retry") o.retry = true;
    else if (a === "--brand-sites") o.brandSites = true;
    else if (a === "--raw-dir") o.rawDirs.push(argv[++i]);
    else if (["--file", "--project", "--batch", "--brand", "--collection"].includes(a)) o[a.slice(2)] = argv[++i];
    else if (a === "--limit" || a === "--sample") o[a.slice(2)] = Number(argv[++i]);
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

/** Which docs this run looks at: STAGED only, not yet tried (unless retry), something still empty, optional brand, spread across brands. */
export function selectDocs(docs, o) {
  let list = docs.filter((d) => d.data?.state === "STAGED" && (o.retry || !d.data?.importMeta?.contentAt) && missingFields(d.data).length);
  if (o.brand) list = list.filter((d) => String(d.data.brandName ?? "").toLowerCase() === o.brand.toLowerCase());
  const spread = interleaveByBrand(list.map((d) => ({ ...d, brandName: d.data.brandName })), o.sample ?? Infinity);
  return Number.isFinite(o.limit) && o.limit > 0 ? spread.slice(0, o.limit) : spread;
}

/** store: { update(id, data, lastUpdateTime) } . Returns counts and per-doc results. */
export async function runContent(docs, ctx, o, store, nowIso = new Date().toISOString()) {
  const cov = newCoverage();
  const counts = { selected: 0, wrote: 0, conflicts: 0, skippedTransient: 0, nothingFound: 0, writeErrors: 0 };
  const results = [];
  for (const d of selectDocs(docs, o)) {
    counts.selected++;
    const result = await enrichDoc(d.data, ctx);
    const patch = buildPatch(d.data, result, nowIso);
    recordCoverage(cov, d.data, result, patch);
    results.push({ id: d.id, brand: d.data.brandName, name: d.data.productName, filled: patch.filled, missing: patch.missing, sources: result.sources, errors: result.errors, matchScore: result.brandSite?.score, matchUrl: result.brandSite?.url,
      content: { productDescription: result.found.productDescription, benefits: result.found.benefits, ingredients: result.found.ingredients, usage: result.found.usage } });
    if (!patch.filled.length) counts.nothingFound++;
    if (o.apply) {
      try {
        // Nothing found: leave a "tried" marker only when every miss was a definite "not there". A blocked host or a network error leaves the doc
        // untouched so the next run tries again.
        const transient = result.errors.some((e) => !/no_content|http_404|http_410|bad_json|brand-site:no_match|brand-site:unreachable/.test(e));
        if (patch.data || !transient) await store.update(d.id, patch.data ?? patch.marker, d.updateTime);
        if (patch.data) counts.wrote++; else if (transient) counts.skippedTransient++;
      } catch (e) {
        if (e?.code === 9 || /precondition|FAILED_PRECONDITION/i.test(String(e?.message))) counts.conflicts++; else { counts.writeErrors++; console.error(`write failed ${d.id}: ${e?.message}`); }
      }
    }
  }
  return { counts, cov, results };
}

function loadRawIndex(dirs) {
  const files = [];
  for (const dir of dirs) {
    if (!existsSync(dir)) { console.error(`(raw dir not found: ${dir})`); continue; }
    for (const name of readdirSync(dir).filter((n) => /\.json$/i.test(n) && !/^myapi/i.test(n))) {
      try { files.push({ name, json: JSON.parse(readFileSync(join(dir, name), "utf8")) }); } catch { /* not a feed */ }
    }
  }
  return buildRawIndex(files);
}

export async function firestore(project, collection) {
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore, Timestamp } = require("firebase-admin/firestore");
  const db = getFirestore(initializeApp({ projectId: project, credential: applicationDefault() }, `catalogue-content-${Date.now()}`));
  const col = db.collection(collection);
  return {
    async byBatch(batch) {
      const snap = await col.where("importBatchId", "==", batch).get();
      return snap.docs.map((s) => ({ id: s.id, data: s.data(), updateTime: s.updateTime }));
    },
    async update(id, data, lastUpdateTime) { await col.doc(id).update(data, { lastUpdateTime }); },
    Timestamp,
  };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.apply && (!o.project || !o.batch)) { console.error("Refusing: --apply needs --project <id> and --batch <importBatchId>."); process.exit(2); }
  if (!o.file && !(o.project && o.batch)) { console.error("Pass --file <staging.jsonl> or --project <id> --batch <id>."); process.exit(2); }
  const mode = o.apply ? "APPLY" : "DRY RUN (nothing is written)";
  const allowFetch = o.fetch || o.apply;
  let docs, store = null;
  if (o.file) docs = readFileSync(o.file, "utf8").split("\n").filter(Boolean).map((l) => { const r = JSON.parse(l); return { id: r.id, data: { state: "STAGED", ...r } }; });
  else { store = await firestore(o.project, o.collection ?? COLLECTION); docs = await store.byBatch(o.batch); }
  const rawIndex = loadRawIndex(o.rawDirs.length ? o.rawDirs : DEFAULT_RAW);
  console.log(`${mode}. ${docs.length} docs loaded, raw feed index ${rawIndex.size} products, network ${allowFetch ? "ON (1 request/second/host)" : "off (raw feeds only)"}.`);
  const deps = { fetch: globalThis.fetch, scheduler: new Scheduler({ perHostIntervalMs: 1000, maxHosts: 2, maxGlobal: 4 }) };
  const ctx = { rawIndex, allowFetch, host: new Map(), deps, brandSites: o.brandSites ? createBrandSiteRunner({ deps }) : null };
  const { counts, cov, results } = await runContent(docs, ctx, o, store);
  console.log(counts);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = join(HERE, "out");
  mkdirSync(outDir, { recursive: true });
  const base = `content-${o.apply ? "applied" : "dry"}-${stamp}`;
  writeFileSync(join(outDir, `${base}-report.md`), coverageMarkdown(cov, `Content coverage (${mode.split(" ")[0]}, ${o.batch ?? o.file})`));
  writeFileSync(join(outDir, `${base}-results.jsonl`), results.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(coverageMarkdown(cov, "Coverage"));
  console.log(`Report and per-product results written to scripts/catalogue-import/out/${base}-*`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

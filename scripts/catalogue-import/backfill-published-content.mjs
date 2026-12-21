#!/usr/bin/env node
// Copies description / benefits / ingredients / usage from the matching STAGING doc into already-published catalogue-import products
// (products collection, status PUBLISHED_V2, source "catalogue-import"), ONLY where the product's own field is empty.
// Field names are the product-document names the customer app reads (productFeed.ts): productDescription, benefits, ingredients, usage.
// Gentle: one query for the published products, staging docs read by id in groups of <=50, writes in groups of <=50 with a pause,
// lastUpdateTime precondition on every write, stops at the first error. Dry run by default.
//   node scripts/catalogue-import/backfill-published-content.mjs --project glowvai-38bde            (dry run)
//   node scripts/catalogue-import/backfill-published-content.mjs --project glowvai-38bde --apply
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { isEmptyField } from "./content-lib.mjs";

export const FIELDS = ["productDescription", "benefits", "ingredients", "usage"];
const STAGING = "catalogImportStaging", PRODUCTS = "products", BATCH = 50, PAUSE_MS = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (v) => (Array.isArray(v) ? v.join("\n") : typeof v === "string" ? v.trim() : "");

export function parseArgs(argv) {
  const o = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--apply") o.apply = true;
    else if (argv[i] === "--project") o.project = argv[++i];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return o;
}

/** The update for one product, or null. Never overwrites a field that already has text. */
export function buildBackfill(product, staging, nowIso) {
  if (!staging) return null;
  const data = {}, filled = [];
  for (const f of FIELDS) {
    if (!isEmptyField(product[f])) continue;
    const v = text(staging[f]);
    if (v) { data[f] = v; filled.push(f); }
  }
  if (!filled.length) return null;
  const sm = staging.importMeta ?? {};
  if (!product.importMeta?.contentSource && sm.contentSource) data["importMeta.contentSource"] = String(sm.contentSource);
  if (sm.contentReview) data["importMeta.contentReview"] = String(sm.contentReview);
  data["importMeta.contentBackfilledAt"] = nowIso;
  data["importMeta.contentBackfilledFields"] = filled;
  return { data, filled };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!o.project) { console.error("Pass --project <id>."); process.exit(2); }
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const db = getFirestore(initializeApp({ projectId: o.project, credential: applicationDefault() }));
  console.log(o.apply ? "APPLY" : "DRY RUN (nothing is written)");
  const prods = (await db.collection(PRODUCTS).where("status", "==", "PUBLISHED_V2").where("source", "==", "catalogue-import").get()).docs;
  console.log(`${prods.length} published catalogue products.`);
  const counts = { looked: prods.length, noStagingId: 0, noStagingDoc: 0, nothingToFill: 0, wouldWrite: 0, wrote: 0, byField: {} };
  const plans = [];
  for (let i = 0; i < prods.length; i += BATCH) {
    const group = prods.slice(i, i + BATCH);
    const withId = group.filter((p) => { const ok = p.get("importStagingId"); if (!ok) counts.noStagingId++; return ok; });
    const stDocs = withId.length ? await db.getAll(...withId.map((p) => db.collection(STAGING).doc(String(p.get("importStagingId"))))) : [];
    withId.forEach((p, k) => {
      const st = stDocs[k];
      if (!st.exists) { counts.noStagingDoc++; return; }
      const plan = buildBackfill(p.data(), st.data(), new Date().toISOString());
      if (!plan) { counts.nothingToFill++; return; }
      plans.push({ ref: p.ref, updateTime: p.updateTime, ...plan });
      for (const f of plan.filled) counts.byField[f] = (counts.byField[f] ?? 0) + 1;
    });
    if (i + BATCH < prods.length) await sleep(500);
  }
  counts.wouldWrite = plans.length;
  if (o.apply) {
    for (let i = 0; i < plans.length; i += BATCH) {
      for (const p of plans.slice(i, i + BATCH)) {
        try { await p.ref.update(p.data, { lastUpdateTime: p.updateTime }); counts.wrote++; }
        catch (e) { console.error(`STOPPED at ${p.ref.id}: ${e?.message}`); console.log(JSON.stringify(counts)); process.exit(1); }
      }
      if (i + BATCH < plans.length) await sleep(PAUSE_MS);
    }
  }
  console.log(JSON.stringify(counts));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

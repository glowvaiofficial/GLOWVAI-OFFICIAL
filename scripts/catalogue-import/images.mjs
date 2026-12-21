#!/usr/bin/env node
// Photo step of the catalogue import: download each product's source photos once, process them, SELF-HOST them in Cloud Storage, and point
// the product's `pictures` at the hosted copies. Never hotlinks.
//   node scripts/catalogue-import/images.mjs --file out/trial10.jsonl --limit 10                         DRY RUN: lists what it would fetch (no network, no writes)
//   node scripts/catalogue-import/images.mjs --batch <batchId> --project <id> --limit 10                  DRY RUN reading the batch's STAGED docs from Firestore
//   node scripts/catalogue-import/images.mjs --batch <batchId> --project <id> --bucket <name> --apply     real work
//   node scripts/catalogue-import/images.mjs --rollback-images <batchId> --project <id> --bucket <name> [--apply]
// Options: --collection (default catalogImportStaging), --max-per-product 4, --limit N, --url-style storage|firebase (public URL form), --out <dir>.
// Credentials: application default (gcloud auth application-default login). Real work needs --apply AND --project AND --bucket.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readJsonl } from "./load.mjs";
import { Scheduler, pickSourceUrls, runImages, runRollbackImages, renderReport, canWritePictures, picturesPatch, OBJECT_NAME_RE, hostedPrefix } from "./images-lib.mjs";

import { COLLECTION } from "./load.mjs"; // catalogImportStaging
const here = dirname(fileURLToPath(import.meta.url));

export function parseArgs(argv) {
  const o = { apply: false, maxPerProduct: 4, urlStyle: "storage" };
  const names = { "--file": "file", "--batch": "batch", "--project": "project", "--bucket": "bucket", "--limit": "limit", "--max-per-product": "maxPerProduct",
    "--rollback-images": "rollbackImages", "--url-style": "urlStyle", "--out": "out", "--collection": "collection" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (names[a]) o[names[a]] = argv[++i];
  }
  for (const k of ["limit", "maxPerProduct"]) if (o[k] !== undefined) o[k] = Math.max(0, parseInt(o[k], 10) || 0) || undefined;
  o.maxPerProduct ??= 4;
  return o;
}

function realServices(project, bucketName, collection = COLLECTION) {
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const app = initializeApp({ projectId: project, credential: applicationDefault() }, `catalogue-images-${Date.now()}`);
  const db = getFirestore(app);
  const col = db.collection(collection);
  const store = {
    async queryByBatch(batchId) {
      const snap = await col.where("importBatchId", "==", batchId).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    },
    /** merge-update of pictures/updatedAt/importMeta.imagesDoneAt only, re-checking status inside a transaction. */
    async updatePictures(id, urls, nowIso) {
      return db.runTransaction(async (tx) => {
        const ref = col.doc(id);
        const snap = await tx.get(ref);
        if (!snap.exists) return "missing";
        if (!canWritePictures(snap.data())) return "skipped_published";
        tx.update(ref, picturesPatch(urls, nowIso));
        return "updated";
      });
    },
    async clearPictures(id) {
      return db.runTransaction(async (tx) => {
        const ref = col.doc(id);
        const snap = await tx.get(ref);
        if (!snap.exists || !canWritePictures(snap.data())) return "skipped";
        tx.update(ref, { pictures: [], updatedAt: new Date().toISOString(), "importMeta.imagesDoneAt": null });
        return "cleared";
      });
    },
  };
  let storage = null;
  if (bucketName) {
    const { Storage } = require("@google-cloud/storage");
    const bucket = new Storage({ projectId: project }).bucket(bucketName);
    storage = {
      async exists(path) { return (await bucket.file(path).exists())[0]; },
      async upload(path, buf, { contentType, cacheControl }) {
        await bucket.file(path).save(buf, { resumable: false, contentType, metadata: { cacheControl } });
      },
      async deletePrefix(prefix) {
        const [files] = await bucket.getFiles({ prefix });
        const ours = files.filter((f) => OBJECT_NAME_RE.test(f.name.slice(prefix.length))); // only files this script could have made
        for (const f of ours) await f.delete({ ignoreNotFound: true });
        return ours.length;
      },
    };
  }
  return { store, storage };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const real = o.apply;
  if (real && (!o.project || !o.bucket)) { console.error("Refusing: --apply needs --project <id> and --bucket <name>."); process.exit(2); }
  if (!["storage", "firebase"].includes(o.urlStyle)) { console.error("--url-style must be storage or firebase."); process.exit(2); }

  if (o.rollbackImages) {
    if (!o.project) { console.error("Rollback needs --project (it reads the batch)."); process.exit(2); }
    if (o.apply && !o.bucket) { console.error("Rollback --apply needs --bucket."); process.exit(2); }
    console.log(`Rollback of photos for batch ${o.rollbackImages}: ${o.apply ? "APPLY" : "DRY RUN (reads only)"}`);
    const { store, storage } = realServices(o.project, o.bucket, o.collection);
    console.log(await runRollbackImages(store, storage, o.rollbackImages, o));
    return;
  }

  let docs, batchId;
  if (o.file) {
    const recs = readJsonl(readFileSync(o.file, "utf8"));
    docs = recs.map((r) => ({ id: r.id, data: { state: "STAGED", ...r } })); // file records are staged-to-be; the real guard re-checks the stored doc
    batchId = recs[0]?.importBatchId;
  } else if (o.batch) {
    if (!o.project) { console.error("--batch reads Firestore: pass --project."); process.exit(2); }
    batchId = o.batch;
    docs = (await realServices(o.project, undefined, o.collection).store.queryByBatch(o.batch)).filter((d) => d.data.state === "STAGED");
  } else { console.error("Pass --file <jsonl> or --batch <importBatchId> --project <id>."); process.exit(2); }

  if (!real) {
    let products = 0, urls = 0, rejected = 0;
    for (const d of docs) {
      if (o.limit && products >= o.limit) break;
      const p = pickSourceUrls(d.data, o.maxPerProduct);
      products++; urls += p.urls.length; rejected += p.rejected.length;
      console.log(`${d.id}  ${d.data.productName ?? d.data.name ?? ""}`);
      for (const u of p.urls) console.log(`   would fetch ${u}`);
      for (const r of p.rejected) console.log(`   would reject (${r.reason}) ${r.url}`);
    }
    console.log(`DRY RUN: ${products} products, ${urls} images to fetch, ${rejected} URLs rejected. No network used, nothing written. Add --apply --project --bucket to run.`);
    return;
  }

  const sharp = createRequire(new URL("../../package.json", import.meta.url))("sharp");
  const { store, storage } = realServices(o.project, o.bucket, o.collection);
  const deps = { fetch: globalThis.fetch, scheduler: new Scheduler(), sharp, storage, bucket: o.bucket, urlStyle: o.urlStyle };
  const nowIso = new Date().toISOString();
  console.log(`Photos for batch ${batchId}: APPLY, project ${o.project}, bucket ${o.bucket}, up to ${o.limit ?? "all"} products`);
  const { stats, manifest } = await runImages(docs, deps, store, { apply: true, limit: o.limit, maxPerProduct: o.maxPerProduct, concurrency: 4, nowIso });
  const outDir = o.out ?? join(here, "out");
  mkdirSync(outDir, { recursive: true });
  const stamp = nowIso.replace(/[:.]/g, "-");
  writeFileSync(join(outDir, `images-manifest-${stamp}.json`), JSON.stringify({ batchId, bucket: o.bucket, at: nowIso, products: manifest }, null, 2));
  writeFileSync(join(outDir, `images-report-${stamp}.md`), renderReport(batchId, stats, "apply", o.bucket));
  writeFileSync(join(outDir, `images-stats-${stamp}.json`), JSON.stringify(stats, null, 2));
  console.log(renderReport(batchId, stats, "apply", o.bucket));
  console.log(`Manifest and report written to ${outDir}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

#!/usr/bin/env node
// Loads a staging jsonl (from prepare.mjs) into the Firestore `products` collection.
//   node scripts/catalogue-import/load.mjs --file out/catalogue-staging.jsonl                       dry run: prints counts, touches nothing
//   node scripts/catalogue-import/load.mjs --file ... --project <id> --apply                         creates missing products
//   node scripts/catalogue-import/load.mjs --rollback <batchId> --project <id> --apply               deletes this batch's products that are still unpublished
// Rules: writes need BOTH --apply and --project. Create-only (an existing doc is never overwritten). Ids are derived from the match key, so a re-run
// creates nothing new. Docs go to collection catalogImportStaging (state STAGED, also HIDDEN + approvalStatus PENDING), with no stock and no vendor. Pictures are written only with --with-images.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const BATCH_SIZE = 400;
export const COLLECTION = "catalogImportStaging"; // staged imports never live in the live `products` collection; override with --collection

export function parseArgs(argv) {
  const o = { apply: false, withImages: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--with-images") o.withImages = true;
    else if (["--file", "--project", "--rollback", "--batch-id", "--collection"].includes(a)) o[a.slice(2).replace(/-(\w)/g, (_m, c) => c.toUpperCase())] = argv[++i];
  }
  return o;
}

export function readJsonl(text) {
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
    try { return JSON.parse(l); } catch { throw new Error(`staging file line ${i + 1} is not valid JSON`); }
  });
}

export const chunk = (arr, n = BATCH_SIZE) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/** The Firestore document for a staging record. Forces the unpublished state whatever the file says. */
export function toDocument(rec, { withImages = false, batchId, nowIso }) {
  const { id: _id, ...doc } = rec;
  const pictures = Array.isArray(doc.pictures) ? doc.pictures : [];
  const out = { ...doc, pictures: withImages ? pictures : [] };
  out.importMeta = { ...(doc.importMeta ?? {}), ...(withImages || !pictures.length ? {} : { imageUrls: pictures }) };
  out.state = "STAGED";
  out.stagedAt = nowIso;
  out.status = "HIDDEN";
  out.approvalStatus = "PENDING";
  out.importBatchId = batchId ?? doc.importBatchId;
  out.createdBy = { id: "catalogue-import", name: "catalogue-import" };
  out.createdAt = nowIso;
  out.updatedAt = nowIso;
  delete out.stock; delete out.createdByVendorId; delete out.variants;
  return out;
}

/**
 * store: { existingIds(ids) -> Set<string>, createMany(entries[{id,data}]) }
 * Returns counts. In dry run nothing is written but the store is still read-only queried only when `lookup` is true.
 */
export async function runLoad(store, records, opts) {
  const ids = new Set();
  const unique = [];
  let duplicateIdsInFile = 0;
  for (const r of records) {
    if (!r.id || !/^ci_[0-9a-f]{28}$/.test(r.id)) throw new Error(`record has no valid import id: ${JSON.stringify(r.productName ?? r).slice(0, 80)}`);
    if (ids.has(r.id)) { duplicateIdsInFile++; continue; }
    ids.add(r.id);
    unique.push(r);
  }
  const counts = { records: records.length, duplicateIdsInFile, wouldCreate: 0, alreadyExist: 0, created: 0, batches: 0 };
  for (const part of chunk(unique)) {
    const existing = opts.apply || opts.lookup ? await store.existingIds(part.map((p) => p.id)) : new Set();
    const fresh = part.filter((p) => !existing.has(p.id));
    counts.alreadyExist += part.length - fresh.length;
    counts.wouldCreate += fresh.length;
    if (opts.apply && fresh.length) {
      await store.createMany(fresh.map((p) => ({ id: p.id, data: toDocument(p, opts) })));
      counts.created += fresh.length;
      counts.batches++;
    }
  }
  return counts;
}

/** Which documents a rollback may delete: same batch id, state STAGED (never a doc that was published or copied to products). */
export function selectRollback(docs, batchId) {
  if (!batchId) return [];
  return docs.filter((d) => d.data?.importBatchId === batchId && d.data?.source === "catalogue-import" && d.data?.state === "STAGED").map((d) => d.id);
}

/** store: { queryByBatch(batchId) -> [{id,data}], deleteMany(ids) } */
export async function runRollback(store, batchId, opts) {
  const docs = await store.queryByBatch(batchId);
  const ids = selectRollback(docs, batchId);
  const counts = { inBatch: docs.length, deletable: ids.length, keptBecausePublished: docs.length - ids.length, deleted: 0 };
  if (opts.apply) for (const part of chunk(ids)) { await store.deleteMany(part); counts.deleted += part.length; }
  return counts;
}

async function firestoreStore(project, collection = COLLECTION) {
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const app = initializeApp({ projectId: project, credential: applicationDefault() }, `catalogue-import-${Date.now()}`);
  const db = getFirestore(app);
  const col = db.collection(collection);
  return {
    async existingIds(ids) {
      const snaps = await db.getAll(...ids.map((id) => col.doc(id)), { fieldMask: [] });
      return new Set(snaps.filter((s) => s.exists).map((s) => s.id));
    },
    async createMany(entries) {
      const b = db.batch();
      for (const e of entries) b.create(col.doc(e.id), e.data); // create() fails if the doc exists: never overwrites
      await b.commit();
    },
    async queryByBatch(batchId) {
      const snap = await col.where("importBatchId", "==", batchId).get();
      return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    },
    async deleteMany(ids) {
      const b = db.batch();
      for (const id of ids) b.delete(col.doc(id));
      await b.commit();
    },
  };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.apply && !o.project) { console.error("Refusing: --apply needs an explicit --project <firebase project id>."); process.exit(2); }
  const mode = o.apply ? "APPLY" : "DRY RUN (nothing is written; add --apply and --project to write)";
  if (o.rollback) {
    console.log(`Rollback of batch ${o.rollback}: ${mode}`);
    if (!o.project) { console.error("A rollback dry run still has to read the project: pass --project (reads only)."); process.exit(2); }
    console.log(await runRollback(await firestoreStore(o.project, o.collection), o.rollback, o));
    return;
  }
  if (!o.file) { console.error("Pass --file <catalogue-staging.jsonl>."); process.exit(2); }
  const records = readJsonl(readFileSync(o.file, "utf8"));
  const batchId = o.batchId ?? records[0]?.importBatchId;
  if (!batchId) { console.error("No importBatchId in the file; pass --batch-id."); process.exit(2); }
  console.log(`Load ${records.length} records, batch ${batchId}, images ${o.withImages ? "ON" : "off (URLs kept in importMeta.imageUrls)"}: ${mode}`);
  const store = o.project ? await firestoreStore(o.project, o.collection) : { existingIds: async () => new Set(), createMany: async () => { throw new Error("no store"); } };
  console.log(await runLoad(store, records, { apply: o.apply, lookup: !!o.project, withImages: o.withImages, batchId, nowIso: new Date().toISOString() }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

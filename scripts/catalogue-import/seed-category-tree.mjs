#!/usr/bin/env node
// Appends the import's category nodes to the live tree document admin_config/categories.
//   node scripts/catalogue-import/seed-category-tree.mjs                                    dry run, offline: merges onto the built-in five, prints the tree and a diff
//   node scripts/catalogue-import/seed-category-tree.mjs --project <id>                     dry run that READS the live document (nothing written)
//   node scripts/catalogue-import/seed-category-tree.mjs --apply --project <id>             backup, then write the merged tree
//   node scripts/catalogue-import/seed-category-tree.mjs --rollback <backupId> --project <id> [--apply]
// Rules: writes need BOTH --apply and --project. Existing nodes/subcategories are never removed or renamed (checked before writing);
// new ones are appended. The current document is copied to admin_config_backups/<categories-timestamp> first (or a note when it was absent).
// The write itself is a transaction that re-reads the document, so a concurrent admin edit makes it fail instead of being overwritten.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { ADDITIONS_FILE, cleanCategories, diffTrees, mergeTree, readAdditions, validateMerged } from "./categories-lib.mjs";

export const CONFIG_COLLECTION = "admin_config";
export const CONFIG_DOC = "categories";
export const BACKUP_COLLECTION = "admin_config_backups";
export const ACTOR = "catalogue-import";

export function parseArgs(argv) {
  const o = { apply: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (["--project", "--rollback", "--additions"].includes(a)) o[a.slice(2)] = argv[++i];
  }
  return o;
}

export const backupIdFor = (nowMs) => `categories-${new Date(nowMs).toISOString().replace(/[:.]/g, "-")}`;

/** Pure plan: what the document would become. Throws when the merge is not safe. */
export function planSeed(rawDoc, additions) {
  const { categories, added, warnings } = mergeTree(rawDoc, additions);
  const checked = validateMerged(rawDoc, categories);
  if (!checked.ok) throw new Error(`Refusing: the merged tree is not safe: ${checked.problems.join("; ")}`);
  const before = cleanCategories(rawDoc ?? null);
  return { categories, added, warnings, before, after: checked.tree, diff: diffTrees(before, checked.tree), noChange: added.nodes.length === 0 && added.subcategories.length === 0 };
}

/**
 * store: { read() -> {exists, data}, writeBackup(id, doc), transact(fn) } (fn receives {read(), set(doc)}).
 * Returns a summary. Re-running after a successful apply changes nothing and writes no backup.
 */
export async function runSeed(store, additions, opts) {
  const now = opts.nowMs ?? Date.now();
  const cur = await store.read();
  const raw = cur.exists ? cur.data : null;
  const plan = planSeed(raw, additions);
  const out = { mode: opts.apply ? "APPLY" : "DRY RUN", docExisted: cur.exists, addedNodes: plan.added.nodes, addedSubcategories: plan.added.subcategories.length, warnings: plan.warnings, diff: plan.diff, noChange: plan.noChange, backupId: null, written: false, tree: plan.after };
  if (!opts.apply || plan.noChange) return out;
  const backupId = backupIdFor(now);
  await store.writeBackup(backupId, cur.exists
    ? { existed: true, takenAt: now, takenBy: ACTOR, original: raw }
    : { existed: false, takenAt: now, takenBy: ACTOR, note: "admin_config/categories was absent (the shop used its built-in default tree)." });
  out.backupId = backupId;
  await store.transact(async (tx) => {
    const again = await tx.read();
    // Same document as the plan was made from, else stop: someone edited the tree meanwhile.
    if (JSON.stringify(again.exists ? again.data : null) !== JSON.stringify(raw)) throw new Error("admin_config/categories changed while seeding; nothing was written. Run again.");
    tx.set({ categories: plan.categories, updatedAt: now, updatedBy: ACTOR });
  });
  out.written = true;
  return out;
}

/** Restores the document from a backup. An `existed: false` backup deletes the document again (back to the built-in tree). */
export async function runRollback(store, backupId, opts) {
  const b = await store.readBackup(backupId);
  if (!b) throw new Error(`No backup ${backupId} in ${BACKUP_COLLECTION}.`);
  const out = { mode: opts.apply ? "APPLY" : "DRY RUN", backupId, action: b.existed ? "restore the saved document" : "delete admin_config/categories (it was absent before seeding)", done: false };
  if (!opts.apply) return out;
  await store.restore(b.existed ? b.original : null);
  out.done = true;
  return out;
}

async function firestoreStore(project) {
  const require = createRequire(new URL("../../package.json", import.meta.url));
  const { initializeApp, applicationDefault } = require("firebase-admin/app");
  const { getFirestore } = require("firebase-admin/firestore");
  const app = initializeApp({ projectId: project, credential: applicationDefault() }, `category-seed-${Date.now()}`);
  const db = getFirestore(app);
  const ref = db.collection(CONFIG_COLLECTION).doc(CONFIG_DOC);
  const backups = db.collection(BACKUP_COLLECTION);
  return {
    async read() { const s = await ref.get(); return { exists: s.exists, data: s.exists ? s.data() : null }; },
    async writeBackup(id, doc) { await backups.doc(id).create(doc); },
    async readBackup(id) { const s = await backups.doc(id).get(); return s.exists ? s.data() : null; },
    async transact(fn) {
      await db.runTransaction(async (t) => fn({
        read: async () => { const s = await t.get(ref); return { exists: s.exists, data: s.exists ? s.data() : null }; },
        set: (doc) => t.set(ref, doc),
      }));
    },
    async restore(original) { if (original === null) await ref.delete(); else await ref.set(original); },
  };
}

const offlineStore = { read: async () => ({ exists: false, data: null }) };

function printResult(r) {
  console.log(`${r.mode}${r.mode === "DRY RUN" ? " (nothing is written; add --apply and --project to write)" : ""}`);
  console.log(`Current document: ${r.docExisted ? "present" : "absent (built-in five categories)"}`);
  console.log("Merged tree:");
  for (const c of r.tree) console.log(`  ${c.id} "${c.label}" [${c.subcategories.map((s) => s.id).join(", ")}]`);
  console.log("Diff:");
  console.log(r.diff.length ? r.diff.map((l) => `  ${l}`).join("\n") : "  (no change: already seeded)");
  for (const w of r.warnings) console.log(`WARNING: ${w}`);
  if (r.backupId) console.log(`Backup: ${BACKUP_COLLECTION}/${r.backupId}`);
  if (r.written) console.log("Written.");
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.apply && !o.project) { console.error("Refusing: --apply needs an explicit --project <firebase project id>."); process.exit(2); }
  if (o.rollback) {
    if (!o.project) { console.error("A rollback needs --project (a dry run only reads)."); process.exit(2); }
    console.log(await runRollback(await firestoreStore(o.project), o.rollback, o));
    return;
  }
  const additions = readAdditions(o.additions ?? ADDITIONS_FILE);
  const store = o.project ? await firestoreStore(o.project) : offlineStore;
  printResult(await runSeed(store, additions, o));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

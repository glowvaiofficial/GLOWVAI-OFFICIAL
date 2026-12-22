#!/usr/bin/env node
// Fills the pack size (fields `size` and `volume`, which the importer writes together) on STAGED catalogue docs when the product name clearly states one.
// The admin publish check (productFields.checkProduct) needs `volume` non-empty, free text up to 40 characters, e.g. "30 ml"; importedCatalogMethods reads size || volume.
//   Dry run (default, reads Firestore once per batch, writes nothing):
//     node scripts/catalogue-import/derive-pack-size.mjs --project glowvai-38bde --batch <id> [--batch <id2>] [--file docs.json]
//   Apply (small batches of <=50 docs, 500ms pause, STAGED + empty size only, lastUpdateTime precondition, stops on the first error):
//     node scripts/catalogue-import/derive-pack-size.mjs --apply --project glowvai-38bde --batch <id>
// Never guesses: a name with two different sizes, or none, is left alone.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const UNITS = {
  ml: "ml", mls: "ml", millilitre: "ml", milliliter: "ml", millilitres: "ml", milliliters: "ml",
  l: "l", ltr: "l", litre: "l", liter: "l", litres: "l", liters: "l",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gr: "g",
  kg: "kg", kgs: "kg", kilogram: "kg", kilograms: "kg",
  mg: "mg",
  oz: "oz", "fl oz": "fl oz", "fl.oz": "fl oz", "fl. oz": "fl oz", floz: "fl oz",
  pcs: "pcs", pc: "pcs", piece: "pcs", pieces: "pcs", pack: "pcs", sheets: "pcs", sheet: "pcs", tablets: "pcs", capsules: "pcs", strips: "pcs", patches: "pcs", count: "pcs", ct: "pcs", pairs: "pcs", pair: "pcs",
};
const UNIT_ALT = Object.keys(UNITS).sort((a, b) => b.length - a.length).map((u) => u.replace(/[.]/g, "\\.").replace(/ /g, "\\s?")).join("|");
// number, optional space/hyphen, unit; the unit must end at a word boundary (so "5 G" ok, "5 Gel" no, "30 mlx" no). Number must not be glued to a letter/digit before it.
const SIZE_RE = new RegExp(`(?<![\\w.])(\\d+(?:[.,]\\d+)?|\\.\\d+)\\s*-?\\s*(${UNIT_ALT})(?![A-Za-z])`, "gi");
// "pack of 3", "set of 2", "combo of 2", "3 x 50 ml" handled below.
const COUNT_OF_RE = /\b(?:pack|set|combo|box|kit)\s+of\s+(\d{1,3})\b/gi;
const MULTI_RE = new RegExp(`(?<![\\w.])(\\d{1,2})\\s*[x×]\\s*(\\d+(?:\\.\\d+)?)\\s*-?\\s*(${UNIT_ALT})(?![A-Za-z])`, "gi");

const fmt = (n) => String(Number(n.toFixed(3)));

function unitOf(raw) {
  return UNITS[raw.toLowerCase().replace(/\s+/g, " ")] ?? UNITS[raw.toLowerCase().replace(/\s+/g, "")] ?? null;
}

/** All size mentions as {key, text, count}. key identifies the quantity for the "two different sizes" check. */
function mentions(name) {
  const found = [];
  let s = String(name ?? "").replace(/\s+/g, " ");
  // "3 x 50 ml" -> one multipack mention (consumed so the inner 50 ml is not counted again).
  s = s.replace(MULTI_RE, (_m, n, v, u) => { const unit = unitOf(u); if (unit) found.push({ key: `${n}x${fmt(Number(v))}${unit}`, text: `${n} x ${fmt(Number(v))} ${unit}`, count: false }); return " "; });
  s = s.replace(COUNT_OF_RE, (_m, n) => { found.push({ key: `${n}pcs`, text: `${n} pcs`, count: true }); return " "; });
  for (const m of s.matchAll(SIZE_RE)) {
    const unit = unitOf(m[2]);
    if (!unit) continue;
    const num = Number(m[1].replace(",", "."));
    if (!(num > 0)) continue;
    // "SPF 50 PA+++" never matches (no unit). A leading-zero shade like "05 Tan 6 G" matches only "6 G".
    if (unit === "pcs") { if (num !== Math.floor(num) || num > 999) continue; found.push({ key: `${num}pcs`, text: `${num} pcs`, count: true }); continue; }
    // normalise l / kg / mg-sized values only to the unit written (no conversion, so "1 kg" stays "1 kg")
    found.push({ key: `${fmt(num)}${unit}`, text: `${fmt(num)} ${unit}`, count: false });
  }
  return found;
}

/** Pack size text ("100 ml", "50 g", "1 kg", "3 pcs", "3 x 50 ml") when the name states exactly one size, else "". */
export function derivePackSize(name) {
  const all = mentions(name);
  if (!all.length) return "";
  const keys = new Set(all.map((m) => m.key));
  if (keys.size > 1) {
    // A weight/volume plus a piece count ("Compact 9 g, 2 pcs") is two sizes: leave it.
    return "";
  }
  return all[0].text;
}

const hasSize = (d) => String(d.size ?? "").trim() !== "" || String(d.volume ?? "").trim() !== "";

/** Docs this run may fill: STAGED, both size fields empty, and the name states one size. */
export function planDocs(docs) {
  const plan = { total: docs.length, missing: 0, fill: [], unresolved: [] };
  for (const d of docs) {
    const data = d.data ?? d;
    if (data.state !== "STAGED" || hasSize(data)) continue;
    plan.missing++;
    const value = derivePackSize(data.productName || data.name);
    if (value) plan.fill.push({ id: d.id, name: data.productName || data.name, value, updateTime: d.updateTime }); else plan.unresolved.push({ id: d.id, name: data.productName || data.name });
  }
  return plan;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** store: { update(id, data, lastUpdateTime) }. Writes in chunks of <=50 with a pause; stops on the first error. */
export async function applyPlan(plan, store, { chunk = 50, pauseMs = 500, nowIso = new Date().toISOString(), log = console.log } = {}) {
  const size = Math.min(chunk, 50);
  let wrote = 0;
  for (let i = 0; i < plan.fill.length; i += size) {
    for (const f of plan.fill.slice(i, i + size)) {
      try { await store.update(f.id, { size: f.value, volume: f.value, "importMeta.packSizeDerivedAt": nowIso }, f.updateTime); wrote++; }
      catch (e) { log(`STOPPED at ${f.id}: ${e?.message}`); return { wrote, stoppedAt: f.id }; }
    }
    if (i + size < plan.fill.length) await sleep(pauseMs);
  }
  return { wrote, stoppedAt: null };
}

function parseArgs(argv) {
  const o = { apply: false, batches: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--from-sources") o.fromSources = true;
    else if (a === "--online") o.online = true;
    else if (a === "--docs") (o.docs ??= []).push(argv[++i]);
    else if (a === "--research-dir" || a === "--cache" || a === "--sample") o[a.slice(2).replace(/-(\w)/g, (_m, c) => c.toUpperCase())] = argv[++i];
    else if (a === "--batch") o.batches.push(argv[++i]);
    else if (a === "--project" || a === "--file" || a === "--collection") o[a.slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${a}`);
  }
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.fromSources) {
    // Local files + brand pages only: never touches Firestore, never writes to it.
    if (o.apply || !o.docs?.length || !o.researchDir) { console.error("--from-sources needs --docs <staging.jsonl> (repeatable) and --research-dir <dir with raw/ raw2/ raw3/>; --apply is not supported."); process.exit(2); }
    const { runFromSources } = await import("./pack-size-sources.mjs");
    const stats = await runFromSources({ docFiles: o.docs, researchDir: o.researchDir, cache: o.cache ?? "scripts/catalogue-import/out/pack-sizes.jsonl", sample: Number(o.sample) || 0, online: !!o.online });
    console.log({ ...stats, blockedHosts: undefined });
    return;
  }
  let docs = [];
  let store = null;
  if (o.file) docs = JSON.parse(readFileSync(o.file, "utf8")).map((d) => ({ id: d.id, updateTime: d.updateTime, data: d }));
  else {
    if (!o.project || !o.batches.length) { console.error("Pass --project <id> --batch <id> (repeatable), or --file <docs.json>."); process.exit(2); }
    const { firestore } = await import("./content.mjs");
    store = await firestore(o.project, o.collection ?? "catalogImportStaging");
    for (const b of o.batches) docs.push(...(await store.byBatch(b)));
  }
  if (o.apply && (!store || !o.project)) { console.error("Refusing: --apply needs live --project and --batch (not --file)."); process.exit(2); }
  const plan = planDocs(docs);
  console.log(`${o.apply ? "APPLY" : "DRY RUN (nothing written)"}: ${plan.total} docs loaded`);
  console.log(`missing pack size (STAGED, size+volume empty): ${plan.missing}`);
  console.log(`parser can fill: ${plan.fill.length}`);
  console.log(`remain unresolved: ${plan.unresolved.length}`);
  const step = Math.max(1, Math.floor(plan.fill.length / 15));
  console.log("samples:");
  for (let i = 0, n = 0; i < plan.fill.length && n < 15; i += step, n++) console.log(`  ${plan.fill[i].name}  ->  ${plan.fill[i].value}`);
  console.log("unresolved samples:");
  for (const u of plan.unresolved.slice(0, 5)) console.log(`  ${u.name}`);
  if (o.apply) console.log(await applyPlan(plan, store));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main().catch((e) => { console.error(e); process.exit(1); });

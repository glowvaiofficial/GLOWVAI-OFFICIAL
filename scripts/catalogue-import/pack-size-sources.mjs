// Finds a pack size for staged products from the sources they came from (never from Firestore, never writes to it).
//   1. Local: the raw brand feeds the importer read (Shopify products.json dumps, Myntra listing dumps) found by product handle / Myntra id.
//   2. Online (--online): the brand's own product page (Shopify `<url>.js`, else JSON-LD / labelled lines in the HTML), polite: robots.txt honoured,
//      <= 2 requests/second per host, 2 workers, a 403/429 stops that host for the run.
// A value is output ONLY when exactly one size is found ("30 ml", "50 g", "1 kg", "3 pcs"); several different sizes = ambiguous = nothing.
//   node scripts/catalogue-import/derive-pack-size.mjs --from-sources --docs <a.jsonl> [--docs <b.jsonl>] --research-dir "<dir with raw/ raw2/ raw3/>" [--sample 50] [--online]
import { readFileSync, readdirSync, existsSync, appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { derivePackSize } from "./derive-pack-size.mjs";

const strip = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/&amp;/g, "&").replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
const LABEL_RE = /\b(?:net\s*(?:qty|quantity|content|contents|weight|wt|volume|vol)|item\s*(?:weight|volume)|(?:pack\s*)?size|volume|weight|quantity|capacity)\s*(?:\(\w+\))?\s*[:\-–=]\s*([^.;|\n]{1,40})/gi;

/** One unambiguous size from several candidate texts (each text must itself state at most one size). "" when none or when they disagree. */
export function uniqueSize(texts) {
  const vals = new Set();
  for (const t of texts) { const v = derivePackSize(t); if (v) vals.add(v); }
  return vals.size === 1 ? [...vals][0] : "";
}

/** Size from "Net Quantity: 30 ml"-style labelled fragments of plain/HTML text. */
export function sizeFromLabelled(text) {
  const t = strip(text);
  const frags = [];
  for (const m of t.matchAll(LABEL_RE)) frags.push(m[1]);
  return uniqueSize(frags);
}

/** Shopify product object (products.json entry or `<url>.js`) -> { volume, source } or null. */
export function sizeFromShopifyProduct(p) {
  if (!p) return null;
  const variantTexts = [];
  for (const o of Array.isArray(p.options) ? p.options : []) for (const v of Array.isArray(o?.values) ? o.values : []) variantTexts.push(String(v));
  for (const v of Array.isArray(p.variants) ? p.variants : []) { if (v.title && v.title !== "Default Title") variantTexts.push(String(v.title)); }
  const distinct = new Set(variantTexts.map(derivePackSize).filter(Boolean));
  if (distinct.size > 1) return null; // several pack sizes sold under one product: ambiguous
  if (distinct.size === 1) return { volume: [...distinct][0], source: "variants" };
  const t = derivePackSize(p.title);
  if (t) return { volume: t, source: "title" };
  const b = sizeFromLabelled(p.body_html ?? p.description ?? "");
  if (b) return { volume: b, source: "description" };
  return null;
}

/** HTML page -> { volume, source } or null: JSON-LD size/weight/name first, then labelled lines in the visible text. */
export function sizeFromHtml(html) {
  const lds = [...String(html).matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  const texts = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (/Product/.test([].concat(n["@type"] ?? []).join(","))) {
      for (const k of ["size", "weight", "name"]) { const v = n[k]; if (typeof v === "string") texts.push(v); else if (v?.value) texts.push(`${v.value} ${v.unitText ?? v.unitCode ?? ""}`); }
      for (const ap of [].concat(n.additionalProperty ?? [])) if (/size|volume|weight|quantity|content/i.test(ap?.name ?? "")) texts.push(String(ap.value ?? ""));
    }
    for (const v of Object.values(n)) if (v && typeof v === "object") walk(v);
  };
  for (const m of lds) { try { walk(JSON.parse(m[1])); } catch { /* ignore bad JSON-LD */ } }
  const ld = uniqueSize(texts.slice(0, 6));
  if (ld) return { volume: ld, source: "json-ld" };
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
  const lab = sizeFromLabelled(body);
  return lab ? { volume: lab, source: "page-label" } : null;
}

// ── local raw feeds ────────────────────────────────────────────────────────────────────────────────────
const handleOf = (url) => { const m = /\/products\/([^/?#]+)/.exec(url ?? ""); return m ? decodeURIComponent(m[1]).toLowerCase() : ""; };
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const myntraIdOf = (url) => { const m = /\/(\d{5,9})(?:\/buy)?\/?(?:[?#].*)?$/.exec(url ?? ""); return m ? m[1] : ""; };

/** Index of raw feeds: Map "host|handle" -> shopify product, Map myntraId -> listing entry. */
export function loadRawFeeds(researchDir) {
  const shop = new Map(); const myntra = new Map();
  for (const sub of ["raw", "raw2", "raw3"]) {
    const dir = join(researchDir, sub);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      let j; try { j = JSON.parse(readFileSync(join(dir, f), "utf8")); } catch { continue; }
      if (Array.isArray(j?.products)) {
        const host = f.replace(/-\d+\.json$/, "");
        for (const p of j.products) if (p?.handle) shop.set(`${host.replace(/^www\./, "")}|${String(p.handle).toLowerCase()}`, p);
      }
      const lists = j?.products ?? [];
      for (const p of Array.isArray(lists) ? lists : []) if (p?.productId) myntra.set(String(p.productId), p);
    }
  }
  return { shop, myntra };
}

/** Local lookup for one staged doc. */
export function localSize(doc, feeds) {
  const url = doc.importMeta?.sourceUrl ?? "";
  const h = handleOf(url);
  if (h && !/myntra\./.test(url)) {
    const p = feeds.shop.get(`${hostOf(url)}|${h}`);
    const r = sizeFromShopifyProduct(p);
    if (r) return { ...r, source: `feed:${r.source}` };
  }
  const mid = /myntra\./.test(url) ? myntraIdOf(url) : "";
  if (mid && feeds.myntra.has(mid)) {
    const e = feeds.myntra.get(mid);
    const v = uniqueSize([e.productName, e.additionalInfo].filter(Boolean));
    if (v) return { volume: v, source: "feed:myntra-title" };
  }
  return null;
}

// ── polite online fetching ───────────────────────────────────────────────────────────────────────────────
export function parseRobots(txt) {
  const disallow = []; let applies = false;
  for (const raw of String(txt).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^(user-agent|disallow)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    if (/^user-agent/i.test(m[1])) applies = m[2].trim() === "*"; else if (applies && m[2].trim()) disallow.push(m[2].trim());
  }
  const res = disallow.map((d) => new RegExp("^" + d.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")));
  return (path) => !res.some((r) => r.test(path));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = "GlowVaiCatalogueBot/1.0 (product pack sizes; polite, honours robots.txt)";

export function makeFetcher({ gapMs = 520, fetchImpl = fetch } = {}) {
  const hosts = new Map(); // host -> { next, robots, blocked }
  const state = (h) => { if (!hosts.has(h)) hosts.set(h, { next: 0, robots: null, blocked: false }); return hosts.get(h); };
  async function paced(host, url, accept) {
    const s = state(host);
    const wait = Math.max(0, s.next - Date.now()); s.next = Math.max(Date.now(), s.next) + gapMs; // reserve the slot synchronously
    if (wait) await sleep(wait);
    const res = await fetchImpl(url, { headers: { "user-agent": UA, accept }, redirect: "follow", signal: AbortSignal.timeout(20000) });
    if (res.status === 403 || res.status === 429) { s.blocked = true; return { status: res.status, text: "" }; }
    return { status: res.status, text: res.ok ? await res.text() : "" };
  }
  return {
    blocked: (host) => state(host).blocked,
    async get(url, accept = "text/html,application/json") {
      const u = new URL(url); const s = state(u.hostname);
      if (s.blocked) return { status: 0, text: "", skipped: "host-blocked" };
      if (!s.robots) { try { const r = await paced(u.hostname, `${u.origin}/robots.txt`, "text/plain"); s.robots = r.status === 200 ? parseRobots(r.text) : () => true; } catch { s.robots = () => true; } }
      if (s.blocked) return { status: 0, text: "", skipped: "host-blocked" };
      if (!s.robots(u.pathname)) return { status: 0, text: "", skipped: "robots" };
      try { return await paced(u.hostname, url, accept); } catch (e) { return { status: 0, text: "", error: String(e?.message ?? e).slice(0, 80) }; }
    },
  };
}

/** Online lookup: Shopify `.js` for /products/ URLs, then the product page HTML. */
export async function onlineSize(doc, fetcher) {
  const url = doc.importMeta?.sourceUrl ?? "";
  if (!/^https:\/\//.test(url)) return { hit: null, note: "no-url" };
  const notes = [];
  if (/\/products\/[^/?#]+/.test(url)) {
    const js = url.replace(/[?#].*$/, "").replace(/\/$/, "") + ".js";
    const r = await fetcher.get(js, "application/json");
    if (r.skipped || r.error) notes.push(r.skipped ?? r.error);
    else if (r.status === 200) { try { const h = sizeFromShopifyProduct(JSON.parse(r.text)); if (h) return { hit: { ...h, source: `site-js:${h.source}` } }; } catch { /* not JSON */ } }
    else notes.push(`js:${r.status}`);
  }
  const p = await fetcher.get(url.replace(/[#].*$/, ""));
  if (p.skipped || p.error) { notes.push(p.skipped ?? p.error); return { hit: null, note: notes.join(",") }; }
  if (p.status === 200) { const h = sizeFromHtml(p.text); if (h) return { hit: { ...h, source: `site-html:${h.source}` } }; } else notes.push(`html:${p.status}`);
  return { hit: null, note: notes.join(",") || "no-size-on-page" };
}

// ── driver ────────────────────────────────────────────────────────────────────────────────────────────────
const readJsonl = (f) => (existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const append = (f, rec) => { mkdirSync(dirname(f), { recursive: true }); appendFileSync(f, JSON.stringify(rec) + "\n"); };

export async function runFromSources({ docFiles, researchDir, cache, sample = 0, online = false, concurrency = 2, log = console.log, fetcher = makeFetcher() }) {
  const missesFile = cache.replace(/\.jsonl$/, "") + "-misses.jsonl";
  const done = new Set([...readJsonl(cache), ...readJsonl(missesFile)].map((r) => r.id));
  let docs = docFiles.flatMap(readJsonl).filter((d) => !String(d.size ?? "").trim() && !String(d.volume ?? "").trim() && !derivePackSize(d.productName || d.name));
  const totalMissing = docs.length;
  docs = docs.filter((d) => !done.has(d.id));
  if (sample) { const step = Math.max(1, Math.floor(docs.length / sample)); docs = docs.filter((_, i) => i % step === 0).slice(0, sample); }
  const feeds = loadRawFeeds(researchDir);
  const stats = { totalMissing, processed: docs.length, local: 0, online: 0, none: 0, bySource: {}, blockedHosts: new Set() };
  const need = [];
  for (const d of docs) {
    const r = localSize(d, feeds);
    if (r) { append(cache, { id: d.id, volume: r.volume, source: r.source }); stats.local++; stats.bySource[r.source] = (stats.bySource[r.source] ?? 0) + 1; } else need.push(d);
  }
  log(`local feeds: ${stats.local} of ${docs.length} sized; ${need.length} left${online ? " -> checking brand pages" : " (offline, not fetched)"}`);
  if (online) {
    let i = 0;
    const worker = async () => {
      while (i < need.length) {
        const d = need[i++];
        const { hit, note } = await onlineSize(d, fetcher);
        if (hit) { append(cache, { id: d.id, volume: hit.volume, source: hit.source }); stats.online++; stats.bySource[hit.source] = (stats.bySource[hit.source] ?? 0) + 1; }
        else { append(missesFile, { id: d.id, source: "none", note }); stats.none++; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, 2) }, worker));
  }
  return stats;
}

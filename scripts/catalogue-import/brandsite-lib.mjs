// Brand-site adapters for the catalogue content step. Our big-brand products were sourced from Myntra (no brand-site URL), so this module
// finds the same product on the brand's OWN website and lets content-lib copy description / benefits / how-to-use / ingredients from there.
//
// How a product is found (conservative, never guesses):
//   1. Per brand site, read the public sitemap once (robots.txt respected, 1 request/second/host) -> list of product URLs with slug tokens.
//   2. Slug pre-score against our normalized name (brand words, sizes and the shade part removed). Only the best 1-2 candidates are fetched.
//   3. The fetched page/JSON gives the real product title; the final score is token similarity of titles, with a size bonus / mismatch penalty.
//   4. A match needs score >= minScore AND a clear margin over the runner-up. Otherwise nothing is filled ("no_match").
// Never bypasses bot protection: a 403/429 stops that host for the run and is reported as "blocked". No proxies, no header tricks.
import { fetchText, extractSections, extractStructured, decodeEntities, urlHost, hostKey, isEmptyField } from "./content-lib.mjs";

/** One entry per brandKey (the doc's brandKey). kind: shopify (sitemap + <product>.json) | page (sitemap + product page JSON-LD/headings) | unreachable. */
export const BRAND_SITES = {
  "mac": { domain: "www.maccosmetics.in", kind: "unreachable", note: "403 on the very first request (bot protection); not bypassed" },
  "maybelline": { domain: "www.maybelline.in", kind: "unreachable", note: "DNS does not resolve from this network" },
  "loreal": { domain: "www.lorealparis.co.in", kind: "page", sitemaps: ["https://www.lorealparis.co.in/sitemap.xml"], aliases: ["l oreal paris", "loreal paris", "loreal", "l oreal"],
    urlFilter: /^https:\/\/www\.lorealparis\.co\.in\/(?!beauty-magazine)[^/]+\/[^/]+(\/[^/]+)?$/, requireProductLd: true },
  "plix": { domain: "www.plixlife.com", kind: "page", sitemaps: ["https://www.plixlife.com/sitemap-products.xml"], aliases: ["plix the plant fix", "the plant fix", "plant fix", "plix"], urlFilter: /\/product\// },
  "foxtale": { domain: "foxtale.in", kind: "shopify", sitemaps: ["https://foxtale.in/sitemap_products.xml"], aliases: ["foxtale"] },
  "bodywise": { domain: "bodywise.com", kind: "shopify", sitemaps: ["https://bodywise.com/sitemap_products_1.xml", "https://bodywise.com/sitemap.xml"], aliases: ["be bodywise", "bodywise"] },
  "cetaphil": { domain: "www.cetaphil.in", kind: "page", sitemaps: ["https://www.cetaphil.in/sitemap_0-product.xml"], aliases: ["cetaphil"], requireProductLd: true },
  "vlcc": { domain: "vlcc.com", kind: "page", sitemaps: ["https://vlcc.com/products-sitemap.xml"], aliases: ["vlcc"] },
  "sebamed": { domain: "sebamed.in", kind: "page", sitemaps: ["https://sebamed.in/wp-sitemap-posts-product-1.xml"], aliases: ["sebamed"] },
  "matrix": { domain: "www.matrixprofessional.in", kind: "page", sitemaps: ["https://www.matrixprofessional.in/sitemap.xml"], aliases: ["matrix professional", "matrix"], urlFilter: /\/product\/.+\/.+/ },
  "wella professionals": { domain: "www.wella.com", kind: "page", sitemaps: ["https://www.wella.com/international/sitemap.xml"], aliases: ["wella professionals", "wella"], urlFilter: /\/(professional|international)\// },
  "streax": { domain: "www.streax.com", kind: "unreachable", note: "site sits behind a Cloudflare Access login (not public)" },
};

export const MIN_SCORE = 0.85; // title similarity needed to accept a match
export const MIN_MARGIN = 0.06; // lead over the runner-up
export const MAX_FETCH_PER_DOC = 2;
export const MAX_SITEMAP_FILES = 8;

// ── Name normalisation ───────────────────────────────────────────────────────────────────────────────────
const STOP = new Set(["the", "a", "an", "and", "of", "for", "with", "to", "in", "on", "by", "your", "ml", "g", "gm", "gms", "l", "kg", "oz", "pack", "combo", "set"]);
const SIZE_RE = /(\d+(?:\.\d+)?)\s?(ml|g|gm|gms|gram|grams|l|ltr|litre|kg|oz)\b/gi;
const stem = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const plain = (s) => decodeEntities(String(s ?? "")).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/['’`]/g, "").replace(/(\d)\.(\d)/g, "$1 $2").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** "30 ml" / "1L" / "200g" -> canonical "30ml" / "1000ml" / "200g"; null when none. */
export function sizeOf(text) {
  const t = String(text ?? "");
  SIZE_RE.lastIndex = 0;
  const m = SIZE_RE.exec(t);
  if (!m) return null;
  let n = Number(m[1]); let u = m[2].toLowerCase();
  if (u === "l" || u === "ltr" || u === "litre") { n *= 1000; u = "ml"; } else if (u === "kg") { n *= 1000; u = "g"; } else if (/^gm|gram/.test(u)) u = "g";
  return `${Math.round(n * 100) / 100}${u}`;
}

/** Splits our product name into the core (what the product is) and the shade/variant part. Sizes are dropped from both. */
export function splitName(name, brandAliases = []) {
  let s = String(name ?? "").replace(SIZE_RE, " ");
  const parts = s.split(/\s+[-–—]\s+|\s*[-–—]\s{2,}/).map((x) => x.trim()).filter(Boolean);
  const core = parts[0] ?? s;
  const shade = parts.slice(1).join(" ");
  let c = plain(core);
  for (const a of [...brandAliases].sort((x, y) => y.length - x.length)) c = ` ${c} `.replace(` ${plain(a)} `, " ").trim();
  return { core: c, shade: plain(shade) };
}
export const tokensOf = (s) => new Set(plain(s).split(" ").map(stem).filter((w) => w && !STOP.has(w)));

/** Sørensen–Dice on token sets, 0..1. */
export function dice(a, b) {
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const x of a) if (b.has(x)) hit++;
  return (2 * hit) / (a.size + b.size);
}

export function slugOfUrl(url) {
  try {
    const segs = new URL(url).pathname.split("/").filter(Boolean).map((x) => decodeURIComponent(x).replace(/\.(html?|php)$/i, ""));
    while (segs.length > 1 && /^(IN_)?\d+$/i.test(segs[segs.length - 1])) segs.pop(); // plix: /product/<slug>/<id>, cetaphil: .../IN_84681.html
    return (segs[segs.length - 1] ?? "").replace(/[-_]+/g, " ");
  } catch { return ""; }
}

// ── Sitemap + robots ───────────────────────────────────────────────────────────────────────────────────
export function parseSitemap(xml) {
  const locs = [...String(xml ?? "").matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s][^<\]]*?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]).trim());
  const isIndex = /<sitemapindex/i.test(xml);
  return { isIndex, locs };
}

/** Minimal robots.txt: rules of "GlowVaiCatalogueBot" if present, else "*". Longest matching Allow/Disallow wins; supports * and $. */
export function parseRobots(text) {
  const groups = [];
  let cur = null, lastWasAgent = false;
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (cur && (k === "allow" || k === "disallow")) cur.rules.push({ allow: k === "allow", path: v });
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && "glowvaicataloguebot".includes(a)));
  const star = groups.filter((g) => g.agents.includes("*"));
  return (mine.length ? mine : star).flatMap((g) => g.rules);
}
export function robotsAllows(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with nothing = allow all
    const rx = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (rx.test(pathAndQuery) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return !best || best.allow;
}

// ── Product extraction from a fetched page / JSON ─────────────────────────────────────────────────────
function jsonLdProduct(html) {
  for (const m of String(html).matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const stack = Array.isArray(j) ? [...j] : [j];
    while (stack.length) {
      const n = stack.pop();
      if (!n || typeof n !== "object") continue;
      if (Array.isArray(n["@graph"])) stack.push(...n["@graph"]);
      if (/Product/i.test([].concat(n["@type"] ?? []).join(","))) return n;
    }
  }
  return null;
}
const pageTitle = (html) => {
  const og = /<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html) ?? /<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/i.exec(html);
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return decodeEntities(String((h1 && h1[1].replace(/<[^>]+>/g, " ")) || (og && og[1]) || (t && t[1].split(/[|–—]| - /)[0]) || "")).replace(/\s+/g, " ").trim();
};

/** -> { title, sections:{productDescription,benefits,ingredients,usage} } from a shopify .json body or an html page. */
export function extractProduct(kind, text, cfg = {}) {
  if (kind === "shopify") {
    let p; try { p = JSON.parse(text)?.product; } catch { return null; }
    if (!p || typeof p.title !== "string") return null;
    return { title: p.title, sections: extractSections(String(p.body_html ?? ""), { intro: true }) };
  }
  const ld = jsonLdProduct(text);
  if (cfg.requireProductLd && !ld) return null;
  const title = (ld && typeof ld.name === "string" && ld.name.trim()) || pageTitle(text);
  if (!title) return null;
  const sections = extractSections(text, { intro: false });
  const structured = extractStructured(text);
  // JSON-LD descriptions often hold an HTML fragment (paragraph + bullet list): prefer its own sectioning for the description.
  if (!sections.productDescription && ld && typeof ld.description === "string") {
    const frag = extractSections(ld.description, { intro: true });
    if (frag.productDescription) sections.productDescription = frag.productDescription;
  }
  if (!sections.productDescription && structured.productDescription) sections.productDescription = structured.productDescription;
  return { title, sections };
}

// ── Matching ────────────────────────────────────────────────────────────────────────────────────────────
export function titleScore(doc, cfg, title, urlSlug = "") {
  const { core, shade } = splitName(doc.productName ?? doc.name, cfg.aliases ?? []);
  const a = tokensOf(core);
  let t = plain(String(title).replace(SIZE_RE, " ").split(/\s+[-–—]\s+/)[0]); // shade / pack part after " - " is not part of the product's identity
  for (const al of [...(cfg.aliases ?? [])].sort((x, y) => y.length - x.length)) t = ` ${t} `.replace(` ${plain(al)} `, " ").trim();
  const b = tokensOf(t);
  let score = dice(a, b);
  // shade words in our name that the title also carries are a small positive signal; never required (a brand page often groups shades)
  const sh = tokensOf(shade);
  if (sh.size) { let h = 0; for (const x of sh) if (b.has(x)) h++; score += 0.04 * (h / sh.size); }
  const mine = sizeOf(doc.size || doc.volume || doc.productName);
  const theirs = sizeOf(title) ?? sizeOf(urlSlug);
  if (mine && theirs) score += mine === theirs ? 0.05 : -0.25;
  // A number on their side that is not on ours (shade 308 vs our 317, 12 vs 24 pack) means a different variant: its text may name that variant.
  const nums = (x) => new Set((plain(String(x).replace(SIZE_RE, " ")).match(/\b\d+\b/g) ?? []));
  const ours = nums(`${doc.productName ?? doc.name} ${doc.variant ?? ""}`);
  for (const n of nums(`${title} ${urlSlug}`)) if (!ours.has(n)) { score -= 0.3; break; }
  return Math.max(0, Math.min(1, Math.round(score * 1000) / 1000));
}

/** Pre-score of sitemap entries against a doc, best first. Slug only, no network. */
export function rankCandidates(doc, cfg, entries) {
  const { core } = splitName(doc.productName ?? doc.name, cfg.aliases ?? []);
  const a = tokensOf(core);
  const mine = sizeOf(doc.size || doc.volume || doc.productName);
  const out = [];
  for (const e of entries) {
    let t = e.slug;
    for (const al of cfg.aliases ?? []) t = ` ${t} `.replace(` ${plain(al)} `, " ").trim();
    let s = dice(a, tokensOf(t));
    const theirs = sizeOf(e.slug);
    if (mine && theirs && mine !== theirs) s -= 0.1;
    if (s >= 0.5) out.push({ url: e.url, slugScore: s });
  }
  return out.sort((x, y) => y.slugScore - x.slugScore);
}

// ── The adapter runner ─────────────────────────────────────────────────────────────────────────────────
/**
 * ctx: { deps:{fetch,scheduler,lookup?,sleep?,limits?}, sites?: BRAND_SITES override }
 * enrich(doc) -> { status:"matched"|"no_match"|"no_adapter"|"unreachable"|"blocked"|"error", sections?, score?, url?, domain?, reason? }  Never throws.
 */
export function createBrandSiteRunner({ deps, sites = BRAND_SITES } = {}) {
  const state = new Map(); // brandKey -> { index, robots, blocked, indexError }
  const robotsByHost = new Map();
  const pageCache = new Map();

  async function robotsFor(host) {
    if (robotsByHost.has(host)) return robotsByHost.get(host);
    const r = await fetchText(`https://${host}/robots.txt`, deps, "text/plain");
    const rules = r.status === "ok" ? parseRobots(r.text) : [];
    const res = { rules, blocked: r.status === "blocked" };
    robotsByHost.set(host, res);
    return res;
  }
  async function polite(url, st, accept) {
    let u; try { u = new URL(url); } catch { return { status: "invalid", reason: "bad_url" }; }
    const rb = await robotsFor(hostKey(u.hostname));
    if (rb.blocked) { st.blocked = true; return { status: "blocked", reason: "robots_blocked" }; }
    if (!robotsAllows(rb.rules, u.pathname + u.search)) return { status: "invalid", reason: "robots_disallow" };
    if (pageCache.has(url)) return pageCache.get(url);
    const r = await fetchText(url, deps, accept);
    if (r.status === "blocked") st.blocked = true;
    pageCache.set(url, r);
    return r;
  }
  async function loadIndex(key, cfg, st) {
    const entries = [];
    const queue = [...cfg.sitemaps];
    let files = 0;
    while (queue.length && files < MAX_SITEMAP_FILES) {
      const url = queue.shift(); files++;
      const r = await polite(url, st, "application/xml,text/xml");
      if (r.status !== "ok") { if (!entries.length && !queue.length) st.indexError = r.reason; continue; }
      const { isIndex, locs } = parseSitemap(r.text);
      if (isIndex) { queue.push(...locs.filter((l) => /product/i.test(l) || !cfg.kind.startsWith("shopify")).slice(0, MAX_SITEMAP_FILES)); continue; }
      for (const loc of locs) {
        if (cfg.urlFilter ? !cfg.urlFilter.test(loc) : cfg.kind === "shopify" && !/\/products\//.test(loc)) continue;
        entries.push({ url: loc, slug: slugOfUrl(loc) });
      }
    }
    st.index = entries;
    return entries;
  }

  return {
    state,
    async enrich(doc) {
      const key = String(doc.brandKey ?? "").toLowerCase();
      const cfg = sites[key];
      if (!cfg) return { status: "no_adapter" };
      if (cfg.kind === "unreachable") return { status: "unreachable", reason: cfg.note ?? "unreachable", domain: hostKey(cfg.domain) };
      const st = state.get(key) ?? {};
      state.set(key, st);
      if (st.blocked) return { status: "blocked", reason: "host_blocked", domain: hostKey(cfg.domain) };
      try {
        const index = st.index ?? (await loadIndex(key, cfg, st));
        if (st.blocked) return { status: "blocked", reason: "host_blocked", domain: hostKey(cfg.domain) };
        if (!index.length) return { status: "error", reason: st.indexError ? `sitemap:${st.indexError}` : "sitemap:empty", domain: hostKey(cfg.domain) };
        const ranked = rankCandidates(doc, cfg, index).slice(0, MAX_FETCH_PER_DOC);
        if (!ranked.length) return { status: "no_match", reason: "no_candidate", domain: hostKey(cfg.domain) };
        const scored = [];
        for (const c of ranked) {
          const fetchUrl = cfg.kind === "shopify" ? `${c.url.split(/[?#]/)[0].replace(/\/$/, "")}.json` : c.url;
          const r = await polite(fetchUrl, st, cfg.kind === "shopify" ? "application/json" : "text/html");
          if (st.blocked) return { status: "blocked", reason: "host_blocked", domain: hostKey(cfg.domain) };
          if (r.status !== "ok") continue;
          const p = extractProduct(cfg.kind, r.text, cfg);
          if (!p) continue;
          scored.push({ url: c.url, score: titleScore(doc, cfg, p.title, slugOfUrl(c.url)), title: p.title, sections: p.sections });
        }
        scored.sort((x, y) => y.score - x.score);
        const best = scored[0], second = scored[1];
        if (!best) return { status: "no_match", reason: "no_page", domain: hostKey(cfg.domain) };
        if (best.score < MIN_SCORE) return { status: "no_match", reason: `low_score:${best.score}`, domain: hostKey(cfg.domain), score: best.score, title: best.title };
        if (second && best.score - second.score < MIN_MARGIN) return { status: "no_match", reason: "ambiguous", domain: hostKey(cfg.domain), score: best.score, title: best.title };
        return { status: "matched", sections: best.sections, score: best.score, url: best.url, title: best.title, domain: hostKey(cfg.domain) };
      } catch (e) {
        return { status: "error", reason: `exception:${e?.message ?? e}`, domain: hostKey(cfg.domain) };
      }
    },
  };
}

export const isMyntraUrl = (u) => /(^|\.)myntra\.com$/.test(urlHost(u));
export { isEmptyField };

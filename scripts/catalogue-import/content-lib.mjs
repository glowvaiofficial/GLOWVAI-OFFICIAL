// Pure-ish helpers for the catalogue content step (content.mjs): fills productDescription / benefits / ingredients / usage on STAGED docs.
// Every outside thing (fetch, DNS, clock, Firestore, disk) is injected, so all of it is testable offline with saved fixtures.
// Rule: never invent content. A field that is not found stays empty and is counted as "missing" in the coverage report.
import { Scheduler, isPrivateIp, validateImageUrl } from "./images-lib.mjs";

export { Scheduler };
export const UA = "GlowVaiCatalogueBot/1.0 (catalogue enrichment; contact glowvai.official@gmail.com)";
export const FIELDS = ["productDescription", "benefits", "ingredients", "usage"];
export const CAPS = { description: 1200, benefit: 120, benefits: 8, usage: 600, ingredients: 2500 };
export const LIMITS = { timeoutMs: 20_000, maxBytes: 6 * 1024 * 1024, maxRedirects: 3, retries: 2 };
export const SOURCES = ["raw-feed", "shopify-json", "jsonld", "html"];

// ── Text helpers ─────────────────────────────────────────────────────────────────────────────────────────
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", hellip: "...", trade: "™", reg: "®", copy: "©", deg: "°", bull: "•", middot: "·", times: "x", eacute: "é", percnt: "%" };
export function decodeEntities(s) {
  return String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " ";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
const squash = (s) => String(s ?? "").replace(/[\u200b-\u200d\ufeff\u00a0]/g, " ").replace(/\s+/g, " ").trim();
const stripBullet = (s) => s.replace(/^[\s•·●▪■◆►▶✓✔✅☑*\-–—>+]+\s*/u, "").trim();

/** Cuts at a sentence end (if one lies past half the limit), else at a word end. Never adds text. */
export function capText(s, max) {
  const t = String(s ?? "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sent = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf(".\n"));
  if (sent > max * 0.5) return cut.slice(0, sent + 1).trim();
  const sp = cut.lastIndexOf(" ");
  return (sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:\-–(]+$/, "").trim();
}

// Lines that are shop furniture, not product content.
const JUNK_LINE = new RegExp([
  "add to (cart|bag|basket)", "buy (it )?now", "notify me", "sold out", "out of stock", "in stock", "wishlist", "check pincode", "delivery (by|in|date)",
  "cash on delivery", "\\bcod\\b", "free (shipping|delivery)", "inclusive of (all )?taxes", "\\bmrp\\b", "(₹|rs\\.?|inr)\\s?\\d", "\\d\\s?(₹)", "\\bcoupon\\b", "use code", "promo code",
  "\\d+\\s?% off", "\\bsave\\s+(₹|rs)", "buy \\d+ get \\d+", "\\bb\\d g\\d\\b", "special offer", "limited (time )?offer", "subscribe", "newsletter", "sign (up|in)", "log ?in",
  "\\bshare\\b", "\\bquantity\\b", "\\bpin ?code\\b", "customer reviews?", "write a review", "be the first to", "\\brated\\b", "\\d+ reviews?", "https?:\\/\\/", "www\\.", "@[a-z0-9-]+\\.[a-z]{2,}",
  "expiry date", "shelf life", "address\\s*:", "manufactured (by|at)", "marketed by", "packed by", "net (wt|weight|content|quantity|vol)", "country of origin", "customer care", "\\b\\d{6}\\b", "best before", "batch (no|number)", "mfg\\.? date", "t&c", "terms (and|&) conditions", "all rights reserved", "click here", "view (all|more|details)", "read more", "show more", "continue shopping", "gift wrap", "size guide",
].join("|"), "i");
export const isJunkLine = (s) => JUNK_LINE.test(s);

// ── HTML -> blocks ──────────────────────────────────────────────────────────────────────────────────────
const HEAD = "\uE000", LI = "\uE001", BOLD_ON = "\uE002", BOLD_OFF = "\uE003";
const DROP_TAGS = "script|style|noscript|svg|template|head|nav|footer|header|select|iframe|aside|dialog|video|picture|figure";

/**
 * -> [{ k: "h"|"li"|"p", text }]. Headings are h1-h6, summary, dt, th, button, legend, and short lines that are only bold.
 * Everything is plain text; no markup survives.
 */
export function htmlToBlocks(html) {
  let s = String(html ?? "");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(new RegExp(`<(${DROP_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, "gi"), " ");
  s = s.replace(/<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi, (m, tag) => {
    const t = tag.toLowerCase();
    const close = m[1] === "/";
    if (/^h[1-6]$|^(summary|dt|th|button|legend)$/.test(t)) return close ? "\n" : `\n${HEAD}`;
    if (t === "li") return close ? "\n" : `\n${LI}`;
    if (t === "strong" || t === "b") return close ? BOLD_OFF : BOLD_ON;
    if (t === "td") return " ";
    if (/^(p|div|section|ul|ol|tr|table|article|br|hr|dd|blockquote|main|details|tbody|thead|dl|form|figcaption)$/.test(t)) return "\n";
    return "";
  });
  s = decodeEntities(s);
  const out = [];
  for (const raw of s.split("\n")) {
    let line = raw;
    let k = "p";
    if (line.startsWith(HEAD)) { k = "h"; line = line.slice(1); }
    else if (line.startsWith(LI)) { k = "li"; line = line.slice(1); }
    const boldOnly = /^\s*\uE002([^\uE002\uE003]*)\uE003\s*[:\-–]?\s*$/.exec(line);
    line = squash(line.replace(/[\uE002\uE003]/g, ""));
    if (!line) continue;
    if (k === "p" && boldOnly && squash(boldOnly[1]).length <= 60) k = "h";
    if (k === "h" && line.length > 80) k = "p";
    out.push({ k, text: k === "li" ? stripBullet(line) : line });
  }
  return out;
}

// ── Section detection ───────────────────────────────────────────────────────────────────────────────────
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9&'? ]+/g, " ").replace(/\s+/g, " ").trim();
/** -> "description" | "benefits" | "usage" | "ingredients" | "other" */
export function classifyHeading(text) {
  const h = norm(text).replace(/\?$/, "");
  if (!h) return "other";
  if (/^(how to (use|apply|wear|use it)|directions?( (for|of) use)?|usage( (instructions?|directions?|tips?))?|(suggested|recommended) use|method of use|application( tips)?|how to apply it)$/.test(h)) return "usage";
  if (/^(full |complete |entire |product )?(list of )?ingredients?( list| declaration)?( inci)?$|^inci( list)?$|^ingredients? inci$/.test(h)) return "ingredients";
  if (/^(key |top |main |major |product |skin |hair )?(benefits|features|highlights)$|^(features|benefits) (and|&) (benefits|features)$|^(why you'?ll love it|why you will love it|why choose.*|why use.*|reasons to love)$/.test(h)) return "benefits";
  if (/^(product |item )?(description|details|overview|information)$|^about( this| the)?( product| item)?$|^what is it$|^the product$|^product highlights? description$/.test(h)) return "description";
  return "other";
}
const INLINE_LABEL = /^(ingredients?|full ingredients?|how to use|how to apply|directions?(?: for use)?|usage|key benefits|benefits|key features|description)\s*[:：]\s*(\S.*)$/i;

/** Blocks -> { description[], benefits[], usage[], ingredients[], intro[] } of block lists. A heading of any other kind closes the open section. */
export function sectionize(blocks) {
  const sec = { description: [], benefits: [], usage: [], ingredients: [], intro: [] };
  let cur = "intro";
  for (const b of blocks) {
    if (b.k === "h") { cur = classifyHeading(b.text); if (cur === "other") cur = null; continue; }
    const inline = b.k === "p" ? INLINE_LABEL.exec(b.text) : null;
    if (inline) {
      const kind = classifyHeading(inline[1]);
      if (kind !== "other") { sec[kind].push({ k: "p", text: inline[2] }); cur = kind === "ingredients" || kind === "usage" || kind === "description" ? cur : kind; continue; }
    }
    if (cur && sec[cur]) sec[cur].push(b);
  }
  return sec;
}

// ── Field builders (each returns "" when nothing trustworthy is found) ─────────────────────────────────────
const sentence = (s) => (/[.!?)"'%]$/.test(s) ? s : `${s}.`);

export function buildDescription(sec, { intro = true } = {}) {
  let blocks = sec.description.filter((b) => b.k === "p");
  if (!blocks.length && intro) blocks = sec.intro.filter((b) => b.k === "p");
  const lines = blocks.map((b) => b.text).filter((t) => t.length >= 25 && !isJunkLine(t));
  const text = lines.join("\n");
  return text.replace(/\s+\n/g, "\n").length >= 40 ? capText(text, CAPS.description) : "";
}

export function buildBenefits(sec) {
  const out = [];
  for (const b of sec.benefits) {
    if (b.k !== "li") continue; // a paragraph is not a list: leave benefits empty rather than split prose
    let t = b.text.replace(/\s+/g, " ").trim();
    if (t.length < 4 || isJunkLine(t) || /\?$/.test(t) || classifyHeading(t) !== "other") continue;
    if (t.length > CAPS.benefit) {
      const first = t.split(/(?<=[.!?])\s/)[0];
      if (first.length >= 4 && first.length <= CAPS.benefit) t = first; else continue;
    }
    t = t.replace(/[.;]+$/, "");
    if (!out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
    if (out.length >= CAPS.benefits) break;
  }
  return out;
}

export function buildUsage(sec) {
  const parts = sec.usage.map((b) => b.text).filter((t) => t.length >= 6 && !isJunkLine(t)).map(sentence);
  const text = parts.join(" ");
  return text.length >= 15 ? capText(text, CAPS.usage) : "";
}

/** The INCI list: a comma-separated run, not marketing text about "key ingredients". */
export function buildIngredients(sec) {
  let text = sec.ingredients.map((b) => b.text).filter((t) => !isJunkLine(t)).join(", ").replace(/,\s*,/g, ",");
  text = text.replace(/^(ingredients?|inci)\s*[:：]\s*/i, "").replace(/[,.\s]+$/, "").trim();
  const items = text.split(/,|;/).map((x) => x.trim()).filter(Boolean);
  if (items.length < 3 || text.length < 20) return "";
  // prose is not an INCI list: a real list has short items
  const long = items.filter((x) => x.length > 70).length;
  if (long > items.length * 0.2) return "";
  if (text.length > CAPS.ingredients) {
    const cut = text.slice(0, CAPS.ingredients);
    text = cut.slice(0, Math.max(cut.lastIndexOf(","), 1)).trim();
  }
  return text;
}

/** HTML (a description fragment or a whole page) -> { productDescription, benefits:[...], ingredients, usage } ("" / [] when absent). */
export function extractSections(html, { intro = true } = {}) {
  const sec = sectionize(htmlToBlocks(html));
  return { productDescription: buildDescription(sec, { intro }), benefits: buildBenefits(sec), ingredients: buildIngredients(sec), usage: buildUsage(sec) };
}

/** JSON-LD Product.description and og/meta description. Only used for the description field. */
export function extractStructured(html) {
  const h = String(html ?? "");
  let desc = "";
  for (const m of h.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let j;
    try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const stack = Array.isArray(j) ? [...j] : [j];
    while (stack.length) {
      const n = stack.pop();
      if (!n || typeof n !== "object") continue;
      if (Array.isArray(n["@graph"])) stack.push(...n["@graph"]);
      const type = [].concat(n["@type"] ?? []).join(",");
      if (/Product/i.test(type) && typeof n.description === "string" && n.description.length > desc.length) desc = n.description;
    }
  }
  let source = desc ? "jsonld" : "";
  if (!desc) {
    const meta = /<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]*>/i.exec(h);
    const c = meta && /content=["']([^"']*)["']/i.exec(meta[0]);
    if (c) { desc = c[1]; source = "jsonld"; }
  }
  desc = squash(decodeEntities(String(desc).replace(/<[^>]+>/g, " ")));
  if (desc.length < 60 || isJunkLine(desc)) return { productDescription: "", source: "" };
  return { productDescription: capText(desc, CAPS.description), source };
}

// ── Doc helpers ─────────────────────────────────────────────────────────────────────────────────────────
export const isEmptyField = (v) => v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
export const missingFields = (doc) => FIELDS.filter((f) => isEmptyField(doc?.[f]));
/** Product page stores benefits as one newline-separated string (live products do too). */
export const benefitsToString = (list) => list.join("\n");

export function shopifyHandle(sourceUrl) {
  try { const m = /\/products\/([^/?#]+)/.exec(new URL(sourceUrl).pathname); return m ? decodeURIComponent(m[1]).toLowerCase() : null; } catch { return null; }
}
export const hostKey = (host) => String(host ?? "").toLowerCase().replace(/^www\./, "");
export function urlHost(u) { try { return hostKey(new URL(u).hostname); } catch { return ""; } }

/** Raw feed index: Shopify products.json files (name = <host>-<n>.json). key = "<host-without-www>/<handle>" -> { body_html, tags }. */
export function buildRawIndex(files) {
  const idx = new Map();
  for (const { name, json } of files) {
    const products = Array.isArray(json?.products) ? json.products : null;
    if (!products) continue; // Myntra listings etc. carry no descriptions
    const host = hostKey(name.replace(/\.json$/i, "").replace(/-\d+$/, ""));
    for (const p of products) if (p?.handle && typeof p.body_html === "string") idx.set(`${host}/${String(p.handle).toLowerCase()}`, { body_html: p.body_html, tags: p.tags });
  }
  return idx;
}
export function lookupRaw(idx, sourceUrl) {
  const h = shopifyHandle(sourceUrl);
  return h ? idx.get(`${urlHost(sourceUrl)}/${h}`) ?? null : null;
}

// ── Fetching ────────────────────────────────────────────────────────────────────────────────────────────
async function readCappedText(res, maxBytes) {
  const len = Number(res.headers.get("content-length"));
  if (Number.isFinite(len) && len > maxBytes) return { tooBig: true };
  if (res.body && typeof res.body.getReader === "function") {
    const reader = res.body.getReader();
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { try { await reader.cancel(); } catch { /* ignore */ } return { tooBig: true }; }
      chunks.push(Buffer.from(value));
    }
    return { text: Buffer.concat(chunks).toString("utf8") };
  }
  const t = typeof res.text === "function" ? await res.text() : Buffer.from(await res.arrayBuffer()).toString("utf8");
  return Buffer.byteLength(t) > maxBytes ? { tooBig: true } : { text: t };
}
const defaultLookup = async (host) => { const { lookup } = await import("node:dns/promises"); return lookup(host, { all: true }); };

/**
 * GET a page or JSON document politely. Never throws.
 * -> { status:"ok", text, contentType, finalUrl } | { status:"missing"|"blocked"|"invalid"|"error", reason, httpStatus? }
 *    missing = 404/410, blocked = 401/403/429-after-retries (the host does not want us: callers stop asking that host).
 * deps: { fetch, scheduler, lookup?, sleep?, limits? }
 */
export async function fetchText(url, deps, accept = "text/html,application/json;q=0.9") {
  const L = { ...LIMITS, ...(deps.limits ?? {}) };
  const sleep = deps.sleep ?? deps.scheduler.sleep;
  const lookup = deps.lookup ?? defaultLookup;
  let current = url, hops = 0;
  for (;;) {
    const v = validateImageUrl(current);
    if (!v.ok) return { status: "invalid", reason: v.reason };
    if (!/^[0-9.]+$/.test(v.host) && !v.host.includes(":")) {
      try {
        const addrs = await lookup(v.host);
        if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) return { status: "invalid", reason: "resolves_to_private_address" };
      } catch { return { status: "error", reason: "dns_failed" }; }
    }
    let res, failure;
    for (let attempt = 0; attempt <= L.retries; attempt++) {
      failure = null;
      try {
        res = await deps.scheduler.run(v.host, () => deps.fetch(v.url, { redirect: "manual", headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "en-IN,en;q=0.8" }, signal: AbortSignal.timeout(L.timeoutMs) }));
      } catch (e) {
        failure = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timeout" : "network_error";
        res = null;
      }
      if (res && (res.status === 429 || res.status >= 500)) failure = `http_${res.status}`;
      if (!failure) break;
      if (res?.body?.cancel) { try { await res.body.cancel(); } catch { /* ignore */ } }
      if (attempt < L.retries) {
        const ra = Number(res?.headers?.get?.("retry-after"));
        await sleep(Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 10_000) : 1000 * 2 ** attempt);
      }
    }
    if (failure) return { status: failure === "http_429" ? "blocked" : "error", reason: failure };
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      if (++hops > L.maxRedirects) return { status: "invalid", reason: "too_many_redirects" };
      try { current = new URL(res.headers.get("location"), v.url).toString(); } catch { return { status: "invalid", reason: "bad_redirect" }; }
      continue;
    }
    if (res.status === 404 || res.status === 410) return { status: "missing", reason: `http_${res.status}`, httpStatus: res.status };
    if (res.status === 401 || res.status === 403) return { status: "blocked", reason: `http_${res.status}`, httpStatus: res.status };
    if (res.status < 200 || res.status >= 300) return { status: "invalid", reason: `http_${res.status}`, httpStatus: res.status };
    const type = String(res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!/^(text\/|application\/(json|xhtml|xml|ld\+json))/.test(type)) return { status: "invalid", reason: `bad_content_type:${type || "none"}` };
    let body;
    try { body = await readCappedText(res, L.maxBytes); } catch { return { status: "error", reason: "read_failed" }; }
    if (body.tooBig) return { status: "invalid", reason: "too_large" };
    return { status: "ok", text: body.text, contentType: type, finalUrl: v.url };
  }
}

// ── Orchestration for one doc ───────────────────────────────────────────────────────────────────────────
const EMPTY = () => ({ productDescription: "", benefits: [], ingredients: "", usage: "" });
const isFound = (f, v) => (f === "benefits" ? v.length > 0 : !!v);

/** Fills `found` with whatever `got` offers for the still-missing fields. Returns the fields it filled. */
function take(found, sources, got, source, need) {
  const filled = [];
  for (const f of need) {
    if (!isFound(f, found[f]) && isFound(f, got[f] ?? (f === "benefits" ? [] : ""))) { found[f] = got[f]; sources[f] = source; filled.push(f); }
  }
  return filled;
}

/**
 * Finds content for one staged doc. Never throws; per-host breaker state lives in `ctx.host` (a Map).
 * ctx: { rawIndex, fetch?, deps?, allowFetch, host: Map }
 * -> { found:{...}, sources:{field:source}, tried:[...], errors:[...] }
 */
export async function enrichDoc(doc, ctx) {
  const need = missingFields(doc);
  const found = EMPTY(), sources = {}, tried = [], errors = [];
  if (!need.length) return { found, sources, tried, errors, need };
  let url = String(doc?.importMeta?.sourceUrl ?? "");
  // Myntra is a retailer behind bot protection: never fetched. Brand-site adapters (ctx.brandSites) cover those docs instead.
  if (/(^|\.)myntra\.com$/.test(urlHost(url))) url = "";
  const host = urlHost(url);
  const state = ctx.host.get(host) ?? { jsonOk: true, pageOk: true, blocked: 0 };
  ctx.host.set(host, state);
  const remaining = () => need.filter((f) => !isFound(f, found[f]));

  // 1. raw feed on disk (free)
  const raw = ctx.rawIndex ? lookupRaw(ctx.rawIndex, url) : null;
  if (raw) { tried.push("raw-feed"); take(found, sources, extractSections(raw.body_html, { intro: true }), "raw-feed", need); }

  let brandSite = null;
  if (ctx.allowFetch && ctx.brandSites && remaining().length) {
    // 1b. the brand's own website (matched by name; only a confident match fills anything)
    tried.push("brand-site");
    const r = await ctx.brandSites.enrich(doc);
    if (r.status === "matched") {
      const src = `brand-site:${r.domain}`;
      const got = take(found, sources, r.sections, src, need);
      if (got.length) brandSite = { score: r.score, url: r.url, domain: r.domain };
    } else if (r.status !== "no_adapter") {
      errors.push(`brand-site:${r.status === "no_match" ? "no_match" : r.status}`);
    }
  }
  if (!ctx.allowFetch || !remaining().length || !url) return { found, sources, tried, errors, need, brandSite };

  // 2. <product-url>.json (Shopify)
  if (state.jsonOk && shopifyHandle(url)) {
    tried.push("shopify-json");
    const jsonUrl = `${url.split(/[?#]/)[0].replace(/\/$/, "")}.json`;
    const r = await fetchText(jsonUrl, ctx.deps, "application/json");
    if (r.status === "ok") {
      let body = null;
      try { body = JSON.parse(r.text)?.product?.body_html; } catch { errors.push("shopify-json:bad_json"); }
      if (typeof body === "string") take(found, sources, extractSections(body, { intro: true }), "shopify-json", need);
    } else {
      errors.push(`shopify-json:${r.reason}`);
      if (r.status === "missing") state.jsonMiss = (state.jsonMiss ?? 0) + 1;
      if (r.status === "blocked" || r.status === "error" || r.status === "invalid") state.blocked++;
      if (state.jsonMiss >= 5 || state.blocked >= 5) state.jsonOk = false; // host is not a Shopify store or does not want us
    }
  }
  if (!remaining().length) return { found, sources, tried, errors, need, brandSite };

  // 3. the product page itself: JSON-LD / OpenGraph for the description, section headings for the rest
  if (state.pageOk && state.blocked < 5) {
    tried.push("html");
    const r = await fetchText(url, ctx.deps);
    if (r.status === "ok") {
      const sections = extractSections(r.text, { intro: false });
      const structured = extractStructured(r.text);
      const sectionHit = take(found, sources, sections, "html", need);
      if (remaining().includes("productDescription") && structured.productDescription) take(found, sources, { productDescription: structured.productDescription }, "jsonld", need);
      if (!sectionHit.length && !structured.productDescription) errors.push("html:no_content");
      state.pageFail = 0;
    } else {
      errors.push(`html:${r.reason}`);
      state.pageFail = (state.pageFail ?? 0) + 1;
      if (r.status === "blocked" || r.status === "error") state.blocked++;
      if (state.pageFail >= 5 && state.blocked >= 5) state.pageOk = false;
    }
  }
  return { found, sources, tried, errors, need, brandSite };
}

/** Primary source = the one that supplied most fields (ties: earlier in SOURCES). */
export function primarySource(sources) {
  const n = {};
  for (const s of Object.values(sources)) n[s] = (n[s] ?? 0) + 1;
  const rank = (s) => { const i = SOURCES.indexOf(s); return i < 0 ? SOURCES.length : i; };
  return Object.keys(n).sort((a, b) => n[b] - n[a] || rank(a) - rank(b) || a.localeCompare(b))[0] ?? "";
}

/**
 * The Firestore update for one doc: only fields that are empty in the doc AND found. Dotted importMeta paths so other importMeta keys survive.
 * -> { data, filled:[fields], missing:[fields] } ; data is null when nothing was found (a "tried" marker is still returned in `marker`).
 */
export function buildPatch(doc, result, nowIso) {
  const data = {};
  const filled = [], missing = [];
  for (const f of result.need) {
    if (!isEmptyField(doc[f])) continue; // re-checked: never overwrite
    const v = result.found[f];
    if (isFound(f, v)) { data[f] = f === "benefits" ? benefitsToString(v) : v; filled.push(f); } else missing.push(f);
  }
  const sources = Object.fromEntries(filled.map((f) => [f, result.sources[f]]));
  const meta = {
    "importMeta.contentSource": filled.length ? primarySource(sources) : "none",
    "importMeta.contentSources": sources,
    "importMeta.contentMissing": missing,
    "importMeta.contentAt": nowIso,
  };
  if (result.brandSite && filled.some((f) => String(result.sources[f]).startsWith("brand-site:"))) {
    meta["importMeta.contentMatchScore"] = result.brandSite.score;
    meta["importMeta.contentUrl"] = result.brandSite.url;
  }
  return { data: filled.length ? { ...data, ...meta } : null, marker: meta, filled, missing };
}

// ── Coverage report ─────────────────────────────────────────────────────────────────────────────────────
export function newCoverage() { return { brands: new Map(), total: { docs: 0, complete: 0, skipped: 0, errors: {}, sources: {} } }; }
export function recordCoverage(cov, doc, result, patch) {
  const b = doc.brandName ?? "(none)";
  const row = cov.brands.get(b) ?? { docs: 0, fields: Object.fromEntries(FIELDS.map((f) => [f, { found: 0, missing: 0 }])), sources: {}, errors: {} };
  cov.brands.set(b, row);
  row.docs++; cov.total.docs++;
  for (const f of patch.filled) { row.fields[f].found++; const s = result.sources[f]; row.sources[s] = (row.sources[s] ?? 0) + 1; cov.total.sources[s] = (cov.total.sources[s] ?? 0) + 1; }
  for (const f of patch.missing) row.fields[f].missing++;
  if (!patch.missing.length) cov.total.complete++;
  for (const e of result.errors) { row.errors[e] = (row.errors[e] ?? 0) + 1; cov.total.errors[e] = (cov.total.errors[e] ?? 0) + 1; }
}
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : "-");
export function coverageMarkdown(cov, title) {
  const lines = [`# ${title}`, "", `Docs processed: ${cov.total.docs}. Skipped (nothing to fill / not STAGED): ${cov.total.skipped}. All four fields filled: ${cov.total.complete}.`, "",
    `Fields filled by source: ${Object.entries(cov.total.sources).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}`, "",
    "| Brand | Docs | Description | Benefits | Ingredients | Usage | Sources |", "|---|---|---|---|---|---|---|"];
  const rows = [...cov.brands.entries()].sort((a, b) => b[1].docs - a[1].docs);
  const cell = (r, f) => `${r.fields[f].found}/${r.fields[f].found + r.fields[f].missing} (${pct(r.fields[f].found, r.fields[f].found + r.fields[f].missing)})`;
  for (const [b, r] of rows) lines.push(`| ${b} | ${r.docs} | ${FIELDS.map((f) => cell(r, f)).join(" | ")} | ${Object.entries(r.sources).map(([k, v]) => `${k}:${v}`).join(" ")} |`);
  const tot = Object.fromEntries(FIELDS.map((f) => [f, { found: 0, missing: 0 }]));
  for (const [, r] of rows) for (const f of FIELDS) { tot[f].found += r.fields[f].found; tot[f].missing += r.fields[f].missing; }
  lines.push(`| **All** | ${cov.total.docs} | ${FIELDS.map((f) => `${tot[f].found}/${tot[f].found + tot[f].missing} (${pct(tot[f].found, tot[f].found + tot[f].missing)})`).join(" | ")} | |`);
  if (Object.keys(cov.total.errors).length) { lines.push("", "Fetch problems:", ...Object.entries(cov.total.errors).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v}`)); }
  return lines.join("\n") + "\n";
}

/** Round-robin across brands so a --limit / --sample covers every brand instead of the first one only. */
export function interleaveByBrand(docs, perBrand = Infinity) {
  const groups = new Map();
  for (const d of docs) { const k = d.brandName ?? ""; if (!groups.has(k)) groups.set(k, []); const g = groups.get(k); if (g.length < perBrand) g.push(d); }
  const lists = [...groups.values()];
  const out = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

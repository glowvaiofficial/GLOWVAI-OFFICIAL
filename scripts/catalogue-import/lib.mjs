// Pure helpers for the catalogue import. No file or network access here, so everything is unit-testable.
import { createHash } from "node:crypto";
import { catalogMatchKey, effectiveSize, normalizeBrand } from "../../lib/catalog/matchKey.ts";

export const OFFICIAL = {
  Skincare: ["Face Wash", "Cleanser", "Moisturizer", "Sunscreen", "Serum", "Toner", "Face Mask", "Acne Care", "Eye Cream", "Lip Care", "Exfoliator"],
  Cosmetics: ["Foundation", "Concealer", "Primer", "Compact Powder", "Lipstick", "Lip Gloss", "Mascara", "Eyeliner", "Kajal", "Blush", "Highlighter", "Eyeshadow", "Setting Spray", "Makeup Remover"],
  Haircare: [],
  "Body Care": [],
  Fragrances: [],
  "Personal Care": [],
};
// Same as lib/catalog/options.ts (slugOf, STORE_CATEGORY_OF); kept inline so this script has no build step.
export const slugOf = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const STORE_CATEGORY_OF = { skincare: "skincare", cosmetics: "makeup", haircare: "haircare", "body-care": "bath-body", fragrances: "fragrance", "personal-care": "wellness" };

export const norm = (s) => ` ${String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `;
const re = (p) => new RegExp(p, "i");

export function compileRules(rules) {
  return {
    ...rules,
    _drop: rules.drop.map((d) => ({ ...d, re: re(d.pattern) })),
    _bundleCat: re(rules.bundle.categoryPattern),
    _bundleName: re(rules.bundle.namePattern),
    _rules: rules.rules.map((r) => ({ ...r, re: re(r.pattern) })),
    _noInfo: new Set(rules.noInformationCategories),
    _noteDrop: re(rules.mrp.dropIfNoteMatches),
    _noteReview: re(rules.mrp.reviewIfNoteMatches),
    _aliasKeys: (() => {
      const m = new Map();
      for (const [brand, list] of Object.entries(rules.brandAliases)) {
        for (const a of [brand, ...list]) m.set(normalizeBrand(a), brand);
      }
      return m;
    })(),
  };
}

// ── Names ──────────────────────────────────────────────────────────────────────────────────────
const SIZE_ONLY = /^\s*(\d+(?:\.\d+)?\s*(ml|g|gm|gms|gram|grams|l|ltr|kg|oz|fl\.? ?oz|mg)|trial pack|mini|travel size)\s*$/i;

export function stripBrandPrefix(name, brand, c) {
  const tokens = name.split(/\s+/);
  for (let n = Math.min(4, tokens.length - 1); n >= 1; n--) {
    const key = normalizeBrand(tokens.slice(0, n).join(" "));
    if (key && c._aliasKeys.get(key) === c._aliasKeys.get(normalizeBrand(brand)) && c._aliasKeys.has(key)) {
      return tokens.slice(n).join(" ").replace(/^[-:|,\s]+/, "");
    }
  }
  return name;
}

const titleIfShouting = (s) => (s.length > 4 && s === s.toUpperCase() && /[A-Z]/.test(s) ? s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()) : s);

/** Display name: trimmed, brand prefix removed, " | " pieces joined with " - " (a piece that is only a size is dropped; the size field holds it). */
export function cleanName(raw, brand, c) {
  let s = String(raw ?? "").replace(/[\u200b\u00a0]/g, " ").replace(/\s+/g, " ").trim();
  const parts = s.split(/\s*\|\s*/).filter((p) => p && !SIZE_ONLY.test(p));
  s = parts.join(" - ");
  s = s.replace(/[\s\-–,:]+$/g, "").trim();
  s = stripBrandPrefix(s, brand, c);
  return titleIfShouting(s).slice(0, 150);
}

const SIZE_UNIT = { ml: "ml", g: "g", pc: "pc" };
/** Canonical size ("50g", "100ml", "2pc") from the name, shown as "50 g". Empty when none. */
export function sizeOf(rawName) {
  const canon = effectiveSize({ name: rawName });
  if (!canon) return "";
  const parts = canon.split("+").map((p) => {
    const m = p.match(/^([\d.]+)(ml|g|pc)$/);
    return m ? `${m[1]} ${SIZE_UNIT[m[2]] === "pc" ? "pc" : SIZE_UNIT[m[2]]}` : p;
  });
  return parts.join(" + ");
}

export function cleanBrand(raw) {
  return String(raw ?? "").replace(/\s+/g, " ").trim();
}

// ── Drop / MRP ─────────────────────────────────────────────────────────────────────────────────
export function mrpProblem(row, c) {
  const note = String(row.note ?? "");
  const m = row.mrp;
  if (c._noteDrop.test(note)) return { action: "drop", reason: "no_inr_mrp" };
  if (m === null || m === undefined || m === "" || !Number.isFinite(Number(m)) || Number(m) <= 0) return { action: "drop", reason: "no_mrp" };
  if (Number(m) < c.mrp.minRupees) return { action: "drop", reason: "mrp_absurd_low" };
  if (!Number.isInteger(Number(m))) return { action: "review", reason: "mrp_not_whole_rupees" };
  if (c._noteReview.test(note)) return { action: "review", reason: "mrp_unconfirmed_from_price" };
  if (Number(m) >= c.mrp.reviewAboveRupees) return { action: "review", reason: "mrp_very_high" };
  return null;
}

/** Where the number came from, so the 75%-of-MRP rule can be checked later. */
export function mrpBasis(note) {
  const n = String(note ?? "");
  if (/no crossed-out|selling price/i.test(n)) return "selling-price-only";
  if (/crossed-out/i.test(n)) return "crossed-out-price";
  if (/myntra/i.test(n)) return "retailer-myntra";
  return "other";
}

export function dropReason(row, c, feedText = "") {
  const cat = norm(row.category);
  const name = norm(row.name);
  for (const d of c._drop) {
    if (d.on.includes("category") && d.re.test(cat.trim())) return d.reason;
    if (d.on.includes("category") && d.re.test(cat)) return d.reason;
    if (d.on.includes("name") && d.re.test(name)) return d.reason;
  }
  return null;
}

// ── Classification ─────────────────────────────────────────────────────────────────────────────
function firstRule(text, c) {
  for (const r of c._rules) if (r.re.test(text)) return r;
  return null;
}

const asCand = (r, layer) => (r ? { category: r.category, subcategory: r.subcategory, strength: r.strength, ruleId: r.id, layer } : null);

/**
 * @returns {{status:'confident'|'review', category?, subcategory?, ruleId?, reason?, suggestion?}}
 * Layers: sheet category, feed type/tags, name, brand hint. Never guesses: strong-vs-strong disagreement, bundles,
 * and weak-only matches go to review with a suggestion.
 */
export function classify(row, c, feed = {}) {
  const catText = c._noInfo.has(norm(row.category).trim()) ? "" : norm(row.category);
  const feedText = norm([feed.productType, ...(feed.tags ?? [])].filter(Boolean).join(" "));
  const nameText = norm(row.name);

  const bundleHit = (catText && c._bundleCat.test(catText.trim())) || c._bundleName.test(nameText);
  if (bundleHit) return { status: "review", reason: c.bundle.reason, suggestion: guess(catText, feedText, nameText, c) };

  const cands = [
    catText ? asCand(firstRule(catText, c), "category") : null,
    feedText.trim() ? asCand(firstRule(feedText, c), "feed") : null,
    asCand(firstRule(nameText, c), "name"),
  ].filter(Boolean);
  const strong = cands.filter((x) => x.strength === "strong");
  if (strong.length) {
    const votes = new Map();
    for (const x of strong) votes.set(x.category, (votes.get(x.category) ?? 0) + 1);
    const ranked = [...votes.entries()].sort((a, b) => b[1] - a[1]);
    // Several layers disagree: a category wins only with strictly more votes than any other; a tie is never guessed.
    if (ranked.length > 1 && ranked[0][1] > ranked[1][1]) return { status: "confident", ...pick(strong.find((x) => x.category === ranked[0][0])) };
    if (ranked.length > 1) return { status: "review", reason: "conflicting_signals", suggestion: strong.map((x) => `${x.layer}:${x.category}/${x.subcategory || "-"}`).join(" ; ") };
    return { status: "confident", ...pick(strong[0]) };
  }
  const broad = cands.filter((x) => x.strength === "broad");
  if (broad.length) return { status: "confident", ...pick(broad[0]) };
  const hint = c.brandHints[row.brand];
  const weak = cands.filter((x) => x.strength === "weak");
  if (weak.length) return { status: "review", reason: "ambiguous_type", suggestion: `${weak[0].category}/${weak[0].subcategory || "-"}` };
  if (hint) return { status: "confident", category: hint.category, subcategory: hint.subcategory, ruleId: "brand-hint" };
  return { status: "review", reason: "unmapped_category", suggestion: "" };
}

function pick(x) {
  return { category: x.category, subcategory: x.subcategory, ruleId: x.ruleId };
}
function guess(catText, feedText, nameText, c) {
  for (const t of [catText, feedText, nameText]) {
    if (!t.trim()) continue;
    const r = firstRule(t, c);
    if (r) return `${r.category}/${r.subcategory || "-"}`;
  }
  return "";
}

// ── Output shape ───────────────────────────────────────────────────────────────────────────────
export const docIdOf = (matchKey) => `ci_${createHash("sha256").update(matchKey).digest("hex").slice(0, 28)}`;

export function validateTaxonomy(category, subcategory) {
  if (!Object.hasOwn(OFFICIAL, category)) return false;
  return !subcategory || OFFICIAL[category].includes(subcategory);
}

/** One staging record. Mirrors what the admin product-request approval writes (admin catalogMethods.decideProductRequest), unpublished. */
export function buildStagingDoc({ row, brand, name, size, category, subcategory, ruleId, images, imageSource, mrpBasisValue, batchId }) {
  const matchKey = catalogMatchKey({ brand, name, variant: "", size });
  const catId = slugOf(category);
  const mrp = Number(row.mrp);
  const doc = {
    productName: name,
    name,
    brandName: brand,
    brand,
    brandKey: normalizeBrand(brand),
    category: catId,
    categoryName: category,
    storeCategory: STORE_CATEGORY_OF[catId],
    subcategory: subcategory ? slugOf(subcategory) : "",
    subcategoryName: subcategory || "",
    volume: size,
    size,
    variant: "",
    mrp,
    brandPrice: mrp,
    brandDiscount: 0,
    pictures: images ?? [],
    matchKey,
    approvalStatus: "PENDING",
    status: "HIDDEN",
    source: "catalogue-import",
    importBatchId: batchId,
    importMeta: { sourceUrl: row.url ?? "", sourceCategory: String(row.category ?? ""), mrpBasis: mrpBasisValue, ruleId, imageSource: imageSource ?? "", sheet: row.file, sheetRow: row.row },
  };
  return { id: docIdOf(matchKey), doc };
}

/** Keeps the first record of each match key; the rest are returned as duplicates of it. */
export function dedupe(items, keyOf) {
  const seen = new Map();
  const kept = [];
  const duplicates = [];
  for (const it of items) {
    const k = keyOf(it);
    if (seen.has(k)) duplicates.push({ item: it, of: seen.get(k) });
    else { seen.set(k, it); kept.push(it); }
  }
  return { kept, duplicates };
}

// ── Feed index ─────────────────────────────────────────────────────────────────────────────────
export function handleOfUrl(url) {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/\/products\/([^/?#]+)/);
    return { host: u.hostname.toLowerCase(), handle: m ? decodeURIComponent(m[1]).toLowerCase() : null, myntraId: /myntra\.com$/.test(u.hostname) ? (u.pathname.match(/\/(\d+)\/buy/) || [])[1] ?? null : null };
  } catch { return { host: "", handle: null, myntraId: null }; }
}

const https = (u) => String(u).replace(/^http:\/\//, "https://");
export function indexFeedFile(index, host, json) {
  const list = Array.isArray(json?.products) ? json.products : [];
  for (const p of list) {
    if (p && p.handle) {
      const imgs = (p.images ?? []).map((i) => i?.src).filter(Boolean).map(https);
      const tags = Array.isArray(p.tags) ? p.tags : String(p.tags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
      index.set(`${host}/${String(p.handle).toLowerCase()}`, { images: imgs, productType: p.product_type ?? "", tags, source: "brand-site" });
    } else if (p && p.productId) {
      let imgs = Array.isArray(p.images) ? p.images.map((i) => i?.src).filter(Boolean) : [];
      if (!imgs.length && p.searchImage) imgs = [p.searchImage];
      index.set(`myntra/${p.productId}`, { images: imgs.map(https), productType: p.category ?? p.articleType?.typeName ?? "", tags: [], source: "myntra" });
    }
  }
}

export function lookupFeed(index, url) {
  const h = handleOfUrl(url);
  if (h.myntraId) return index.get(`myntra/${h.myntraId}`) ?? null;
  if (h.handle) return index.get(`${h.host}/${h.handle}`) ?? index.get(`${h.host.replace(/^www\./, "")}/${h.handle}`) ?? index.get(`www.${h.host}/${h.handle}`) ?? null;
  return null;
}

export const imageUrlsOk = (list) => (list ?? []).filter((u) => /^https:\/\/\S+$/.test(u)).slice(0, 4);

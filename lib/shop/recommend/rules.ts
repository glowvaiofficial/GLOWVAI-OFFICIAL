// Recommendation scoring. PURE: no server imports. Cosmetic wording only ("may suit", never a diagnosis).
// Inputs used: the stated profile (skin type, concerns, budget), the two on-device scan counts (inflammatory acne and
// blackheads), the customer's own like/dislike signals, and the catalogue. There is NO sponsorship input at all, so paid
// placement cannot change the order. Skin tone, age and anything else inferred from a face are never used.
// "Bought before" (products in the customer's DELIVERED orders) is a reason label only: it never changes score, order or visibility.

export const RECO_MAX_ITEMS = 20;
export const RECO_MAX_TAGS = 12;
export const RECO_TAG_MAX_LEN = 40;

export const RECO_WORDING = {
  skinType: (t: string) => `May suit your ${t} skin`,
  concern: (c: string) => `May help with ${c}`,
  ingredient: (i: string, c: string) => `Contains ${i}, often used for ${c}`,
  acne: "Made for blemish-prone skin, which your scan counts suggest",
  blackhead: "Made for clogged pores, which your scan counts suggest",
  liked: "You liked this before",
  purchased: "Bought before",
  overBudget: "Above your budget",
  popular: "Popular with GlowVai customers",
  spf: (n: number) => `SPF ${n} sun protection`,
  fragranceFree: "Fragrance free",
} as const;

export interface ProductAttributes {
  skinTypes: string[];
  concerns: string[];
  keyIngredients: string[];
  avoidFor: string[];
  spf?: number;
  fragranceFree?: boolean;
  priceBand?: string;
}

export interface RecoProduct {
  id: string;
  name: string;
  brand: string;
  imageUrl: string;
  unitPrice: number;
  originalPrice: number;
  published: boolean;
  /** null = stock is not tracked (counts as in stock). */
  stock: number | null;
  category?: string;
  /** Raw products.attributes, read defensively. */
  attributes?: unknown;
  /** Existing catalogue text fields (comma separated), used when attributes are missing. */
  skinType?: string;
  concerns?: string;
  keyActives?: string;
  /** Optional popularity number (higher = more popular); only used for the "popular" fallback. */
  popularity?: number;
}

export interface RecoProfile {
  skinType?: string;
  concerns?: string[];
  budgetMax?: number;
}
export interface RecoScan {
  acne: number;
  blackhead: number;
}
export interface RecoFeedback {
  liked: ReadonlySet<string>;
  disliked: ReadonlySet<string>;
  /** Products received in the customer's DELIVERED orders. Optional; display only (see recommend). */
  purchased?: ReadonlySet<string>;
}
export interface RecoItem {
  productId: string;
  name: string;
  brand: string;
  imageUrl: string;
  unitPrice: number;
  originalPrice: number;
  reasons: string[];
  score: number;
}
export type RecoBasis = "profile" | "profile+scan" | "popular";

const norm = (s: unknown): string => (typeof s === "string" ? s.trim().toLowerCase().replace(/\s+/g, " ") : "");

/** Cleans a tag list: trimmed, lower-cased, unique, each <= 40 chars, at most 12. */
export function cleanTags(value: unknown): string[] {
  const parts = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,\n;]/) : [];
  const out: string[] = [];
  for (const p of parts) {
    const t = norm(p);
    if (t && t.length <= RECO_TAG_MAX_LEN && !out.includes(t)) out.push(t);
    if (out.length >= RECO_MAX_TAGS) break;
  }
  return out;
}

/** Reads products.attributes defensively. Anything missing or malformed reads as empty. */
export function readAttributes(raw: unknown): ProductAttributes {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: ProductAttributes = {
    skinTypes: cleanTags(r.skinTypes),
    concerns: cleanTags(r.concerns),
    keyIngredients: cleanTags(r.keyIngredients ?? r.ingredients),
    avoidFor: cleanTags(r.avoidFor),
  };
  if (typeof r.spf === "number" && Number.isFinite(r.spf) && r.spf >= 0 && r.spf <= 100) out.spf = Math.round(r.spf);
  if (typeof r.fragranceFree === "boolean") out.fragranceFree = r.fragranceFree;
  if (typeof r.priceBand === "string" && r.priceBand.trim()) out.priceBand = norm(r.priceBand).slice(0, RECO_TAG_MAX_LEN);
  return out;
}

// Concern words a scan count maps onto. Only the two detected classes are used.
const ACNE_WORDS = ["acne", "blemish", "breakout", "pimple"];
const BLACKHEAD_WORDS = ["blackhead", "pore", "clogged", "congestion"];
// Ingredient to concern hints for the plain-words reason. Cosmetic roles only.
const INGREDIENT_FOR: Record<string, string> = {
  niacinamide: "blemishes and oil balance",
  "salicylic acid": "clogged pores",
  "hyaluronic acid": "hydration",
  ceramide: "a dry, tight feel",
  ceramides: "a dry, tight feel",
  "vitamin c": "dull-looking skin",
  retinol: "fine lines",
  "azelaic acid": "marks and blemishes",
  zinc: "oil balance",
};

const matches = (tags: string[], word: string): boolean => tags.some((t) => t === word || t.includes(word) || word.includes(t));
const hasAny = (tags: string[], words: string[]): boolean => words.some((w) => tags.some((t) => t.includes(w)));

/** The scan level 0-3 from the two detected counts. ASSUMPTION thresholds until calibrated. */
export function scanLevel(n: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n <= 3 ? 1 : n <= 10 ? 2 : 3;
}

export interface ScoreInput {
  profile?: RecoProfile;
  scan?: RecoScan;
  feedback?: RecoFeedback;
  products: RecoProduct[];
}

const hasProfile = (p?: RecoProfile): boolean => !!p && (!!norm(p.skinType) || (p.concerns ?? []).some((c) => norm(c)));

export function basisOf(input: Pick<ScoreInput, "profile" | "scan">): RecoBasis {
  if (!hasProfile(input.profile)) return "popular";
  return input.scan ? "profile+scan" : "profile";
}

/** Only published, in-stock products with a usable price are eligible. */
export const eligible = (p: RecoProduct): boolean => p.published && (p.stock === null || p.stock > 0) && p.unitPrice > 0 && !!p.id;

function tagsOf(p: RecoProduct): ProductAttributes {
  const a = readAttributes(p.attributes);
  // Fallback to the existing catalogue text fields for anything the attributes leave empty.
  if (!a.skinTypes.length) a.skinTypes = cleanTags(p.skinType);
  if (!a.concerns.length) a.concerns = cleanTags(p.concerns);
  if (!a.keyIngredients.length) a.keyIngredients = cleanTags(p.keyActives);
  return a;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function toItem(p: RecoProduct, score: number, reasons: string[]): RecoItem {
  return { productId: p.id, name: p.name, brand: p.brand, imageUrl: p.imageUrl, unitPrice: p.unitPrice, originalPrice: p.originalPrice, reasons: reasons.slice(0, 3), score: round3(score) };
}

/** Best-selling (popularity) then stable by id. Used when there is no profile. */
export function popularItems(products: RecoProduct[], feedback?: RecoFeedback): RecoItem[] {
  return products
    .filter((p) => eligible(p) && !feedback?.disliked.has(p.id))
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0) || (a.id < b.id ? -1 : 1))
    .slice(0, RECO_MAX_ITEMS)
    .map((p, i, all) => toItem(p, all.length ? 1 - i / (all.length + 1) : 0, [RECO_WORDING.popular]));
}

/**
 * Adds the "Bought before" reason (first) to picks the customer already received. Display only: the score and the
 * order are untouched and nothing is hidden. There is no consumable flag in the catalogue, so no re-buy boost.
 */
export function withPurchasedReason(items: RecoItem[], purchased?: ReadonlySet<string>): RecoItem[] {
  if (!purchased || !purchased.size) return items;
  return items.map((i) => (purchased.has(i.productId) ? { ...i, reasons: [RECO_WORDING.purchased, ...i.reasons.filter((r) => r !== RECO_WORDING.purchased)].slice(0, 3) } : i));
}

/** Ranks the catalogue for one customer. Deterministic: ties break on product id. */
export function recommend(input: ScoreInput): { items: RecoItem[]; basis: RecoBasis } {
  const r = rank(input);
  return { items: withPurchasedReason(r.items, input.feedback?.purchased), basis: r.basis };
}

function rank(input: ScoreInput): { items: RecoItem[]; basis: RecoBasis } {
  const feedback = input.feedback ?? { liked: new Set<string>(), disliked: new Set<string>() };
  const basis = basisOf(input);
  if (basis === "popular") return { items: popularItems(input.products, feedback), basis };

  const profile = input.profile!;
  const skinType = norm(profile.skinType);
  const concerns = [...new Set((profile.concerns ?? []).map(norm).filter(Boolean))];
  const acne = input.scan ? scanLevel(input.scan.acne) : 0;
  const blackhead = input.scan ? scanLevel(input.scan.blackhead) : 0;
  const budget = typeof profile.budgetMax === "number" && profile.budgetMax > 0 ? profile.budgetMax : 0;

  const scored: { p: RecoProduct; score: number; reasons: string[] }[] = [];
  const avoided = new Set<string>();
  for (const p of input.products) {
    if (!eligible(p) || feedback.disliked.has(p.id)) continue;
    const a = tagsOf(p);
    const reasons: string[] = [];
    let score = 0;

    if (skinType && skinType !== "not sure") {
      if (matches(a.skinTypes, skinType)) {
        score += 0.25;
        reasons.push(RECO_WORDING.skinType(skinType));
      }
      // A product tagged as not for this skin type is dropped from the ranking.
      if (matches(a.avoidFor, skinType)) {
        avoided.add(p.id);
        continue;
      }
    }
    let concernHits = 0;
    for (const c of concerns) {
      if (matches(a.concerns, c) || matches(a.keyIngredients, c)) {
        concernHits++;
        reasons.push(RECO_WORDING.concern(c));
      }
    }
    if (concerns.length) score += 0.35 * (concernHits / concerns.length);

    // Ingredient reason: a known ingredient that lines up with a stated concern or scan result.
    for (const ing of a.keyIngredients) {
      const role = INGREDIENT_FOR[ing];
      if (!role) continue;
      const wanted = concerns.some((c) => role.includes(c) || (hasAny([c], ACNE_WORDS) && /blemish|oil/.test(role))) || (acne > 0 && /blemish|oil/.test(role)) || (blackhead > 0 && /pore/.test(role));
      if (wanted) {
        score += 0.15;
        reasons.push(RECO_WORDING.ingredient(ing, role));
        break;
      }
    }

    if (acne > 0 && (hasAny(a.concerns, ACNE_WORDS) || hasAny(a.keyIngredients, ["salicylic", "niacinamide", "azelaic"]))) {
      score += 0.05 * acne;
      reasons.push(RECO_WORDING.acne);
    }
    if (blackhead > 0 && (hasAny(a.concerns, BLACKHEAD_WORDS) || hasAny(a.keyIngredients, ["salicylic"]))) {
      score += 0.05 * blackhead;
      reasons.push(RECO_WORDING.blackhead);
    }
    if (a.spf && a.spf >= 15 && p.category && /sun/i.test(p.category)) reasons.push(RECO_WORDING.spf(a.spf));
    if (a.fragranceFree && concerns.includes("sensitivity")) {
      score += 0.05;
      reasons.push(RECO_WORDING.fragranceFree);
    }
    if (feedback.liked.has(p.id)) {
      score += 0.1;
      reasons.push(RECO_WORDING.liked);
    }
    // Price over budget is demoted, never hidden.
    if (budget && p.unitPrice > budget) {
      score -= 0.2 * Math.min(1, (p.unitPrice - budget) / budget + 0.25);
      reasons.push(RECO_WORDING.overBudget);
    }
    // Tiny tagged-product bonus so a tagged match beats an untagged coincidence; deterministic.
    if (a.skinTypes.length || a.concerns.length) score += 0.01;
    scored.push({ p, score, reasons });
  }

  scored.sort((x, y) => y.score - x.score || (x.p.id < y.p.id ? -1 : 1));
  let top = scored.slice(0, RECO_MAX_ITEMS).map((s) => toItem(s.p, Math.max(0, s.score), s.reasons));
  // Nothing matched at all: fall back to popular rather than return an empty or meaningless list.
  if (!top.length || scored.every((s) => s.score <= 0.011 && !s.reasons.length)) {
    const pop = popularItems(input.products.filter((p) => !avoided.has(p.id)), feedback);
    if (pop.length) return { items: pop, basis: "popular" };
  }
  top = top.map((t) => (t.reasons.length ? t : { ...t, reasons: [RECO_WORDING.popular] }));
  return { items: top, basis };
}

// The owner's fixed lists for the vendor Add Product wizard. Pure module: no database, no imports.
// GET /api/vendor/catalog/options serves these; the product request validator checks attribute values against them.
// Category ids are lowercase slugs of the names. They map onto the older StoreCategory ids through STORE_CATEGORY_OF.

export interface OptionSubcategory { id: string; name: string }
export interface OptionCategory { id: string; name: string; subcategories: OptionSubcategory[] }

export const slugOf = (name: string): string => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const SKINCARE_SUBS = ["Face Wash", "Cleanser", "Moisturizer", "Sunscreen", "Serum", "Toner", "Face Mask", "Acne Care", "Eye Cream", "Lip Care", "Exfoliator"] as const;
const COSMETICS_SUBS = ["Foundation", "Concealer", "Primer", "Compact Powder", "Lipstick", "Lip Gloss", "Mascara", "Eyeliner", "Kajal", "Blush", "Highlighter", "Eyeshadow", "Setting Spray", "Makeup Remover"] as const;

export const CATEGORY_NAMES = ["Skincare", "Cosmetics", "Haircare", "Body Care", "Fragrances", "Personal Care"] as const;
const SUBS_OF: Record<string, readonly string[]> = { Skincare: SKINCARE_SUBS, Cosmetics: COSMETICS_SUBS };

export const STATIC_CATEGORIES: readonly OptionCategory[] = CATEGORY_NAMES.map((name) => ({
  id: slugOf(name),
  name,
  subcategories: (SUBS_OF[name] ?? []).map((s) => ({ id: slugOf(s), name: s })),
}));

/** Wizard category id -> the StoreCategory id that product requests have always used. */
export const STORE_CATEGORY_OF: Record<string, string> = {
  skincare: "skincare",
  cosmetics: "makeup",
  haircare: "haircare",
  "body-care": "bath-body",
  fragrances: "fragrance",
  "personal-care": "wellness",
};

export const SKIN_TYPES = ["Normal", "Oily", "Dry", "Combination", "Sensitive", "All Skin Types"] as const;
export const CONCERNS = ["Acne", "Dark Spots", "Pigmentation", "Dryness", "Dullness", "Uneven Skin Tone", "Oil Control", "Hydration", "Sun Protection"] as const;
export const INGREDIENT_TAGS = ["Niacinamide", "Hyaluronic Acid", "Vitamin C", "Salicylic Acid", "Retinol", "Ceramides", "Glycolic Acid", "Aloe Vera", "Vitamin E", "Zinc", "Peptides"] as const;
export const FINISHES = ["Matte", "Glossy", "Natural", "Dewy", "Satin"] as const;
export const COVERAGES = ["Light", "Medium", "Full"] as const;
export const COMPATIBILITIES = ["Oily", "Dry", "Combination", "Sensitive", "All Skin Types"] as const;

export const ATTRIBUTE_OPTIONS = {
  skincare: { skinTypes: [...SKIN_TYPES], concerns: [...CONCERNS], ingredientTags: [...INGREDIENT_TAGS] },
  cosmetics: { finish: [...FINISHES], coverage: [...COVERAGES], compatibility: [...COMPATIBILITIES] },
};

/** Product-request attribute key -> the values it may hold. */
export const ATTRIBUTE_VALUES: Record<string, readonly string[]> = {
  skinTypes: SKIN_TYPES,
  concerns: CONCERNS,
  ingredientTags: INGREDIENT_TAGS,
  finish: FINISHES,
  coverage: COVERAGES,
  compatibility: COMPATIBILITIES,
};
export const ATTRIBUTE_KEYS = Object.keys(ATTRIBUTE_VALUES);
export const MAX_ATTRIBUTE_ITEMS = 12;

const cloneCat = (c: OptionCategory): OptionCategory => ({ id: c.id, name: c.name, subcategories: c.subcategories.map((s) => ({ ...s })) });

/**
 * The category list the app shows. The static lists are the source of truth. An admin tree (admin_config/categories) can only
 * ADD subcategories to a category whose id or label matches one of ours (case-insensitive); its other categories are ignored,
 * because a product request can only be filed under the categories above.
 */
export function mergeAdminTree(adminTree: ReadonlyArray<{ id: string; label: string; subcategories: ReadonlyArray<{ id: string; label: string }> }> | null | undefined): OptionCategory[] {
  const out = STATIC_CATEGORIES.map(cloneCat);
  for (const node of adminTree ?? []) {
    const key = slugOf(node.id);
    const nameKey = slugOf(node.label);
    const target = out.find((c) => c.id === key || c.id === nameKey);
    if (!target) continue;
    const have = new Set(target.subcategories.map((s) => s.name.toLowerCase()));
    for (const s of node.subcategories) {
      const name = String(s.label ?? "").trim();
      if (!name || have.has(name.toLowerCase())) continue;
      have.add(name.toLowerCase());
      target.subcategories.push({ id: slugOf(name), name });
    }
  }
  return out;
}

export interface AttributeInput { [key: string]: unknown }

/** Validates the product-request `attributes` object: whitelisted keys, each an array of known values (max 12, no duplicates). */
export function parseAttributes(raw: unknown): { ok: true; value: Record<string, string[]> } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Attributes must be an object." };
  const out: Record<string, string[]> = {};
  for (const [key, list] of Object.entries(raw as AttributeInput)) {
    const allowed = ATTRIBUTE_VALUES[key];
    if (!allowed) return { ok: false, error: `Unknown attribute: ${key.slice(0, 30)}.` };
    if (!Array.isArray(list)) return { ok: false, error: `${key} must be a list.` };
    if (list.length > MAX_ATTRIBUTE_ITEMS) return { ok: false, error: `${key} can have up to ${MAX_ATTRIBUTE_ITEMS} items.` };
    const seen: string[] = [];
    for (const v of list) {
      if (typeof v !== "string" || !allowed.includes(v)) return { ok: false, error: `${key} has a value GlowVai does not know.` };
      if (!seen.includes(v)) seen.push(v);
    }
    if (seen.length) out[key] = seen;
  }
  return { ok: true, value: out };
}

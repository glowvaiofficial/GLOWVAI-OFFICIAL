// The shop's category tree: categories, each with optional subcategories. Pure rules; the admin console writes the
// document admin_config/categories and the shop reads it. The five original category ids never change meaning, so
// products saved before subcategories existed keep working: a product is in one category and optionally one subcategory.
export interface Subcategory {
  id: string;
  label: string;
}
export interface CategoryNode {
  id: string;
  label: string;
  short: string;
  subcategories: Subcategory[];
}

export const MAX_CATEGORIES = 30;
export const MAX_SUBCATEGORIES = 30;
const ID_RE = /^[A-Za-z][A-Za-z0-9-]{0,39}$/;

const sub = (id: string, label: string): Subcategory => ({ id, label });

// Starting set, from how Indian beauty shops (Nykaa, Purplle) group skincare. The admin can add, rename and remove.
export const DEFAULT_CATEGORIES: readonly CategoryNode[] = [
  { id: "Serums", label: "Serums & Actives", short: "Serums", subcategories: [sub("vitamin-c", "Vitamin C"), sub("niacinamide", "Niacinamide"), sub("hyaluronic-acid", "Hyaluronic acid"), sub("retinol", "Retinol"), sub("aha-bha", "AHA / BHA exfoliants"), sub("face-oil", "Face oils")] },
  { id: "Cleansers", label: "Cleansers & Washes", short: "Cleansers", subcategories: [sub("face-wash", "Face wash"), sub("cleansing-oil-balm", "Cleansing oil & balm"), sub("micellar-water", "Micellar water"), sub("scrubs", "Scrubs & exfoliators"), sub("makeup-remover", "Makeup remover")] },
  { id: "Moisturizers", label: "Moisturizers & Creams", short: "Moisturizers", subcategories: [sub("gel", "Gel moisturizers"), sub("cream", "Face creams"), sub("night-cream", "Night creams"), sub("eye-care", "Eye care"), sub("toner-mist", "Toners & mists")] },
  { id: "Suncare", label: "Sunscreen & SPF", short: "Sunscreen", subcategories: [sub("face-sunscreen", "Face sunscreen"), sub("body-sunscreen", "Body sunscreen"), sub("sun-stick", "Sun sticks"), sub("tinted-sunscreen", "Tinted sunscreen"), sub("after-sun", "After sun")] },
  { id: "Treatments", label: "Spot Treatments", short: "Treatments", subcategories: [sub("acne-spot", "Acne spot treatment"), sub("pimple-patch", "Pimple patches"), sub("pigmentation", "Pigmentation & dark spots"), sub("face-mask", "Face masks"), sub("lip-care", "Lip care")] },
];

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Reads the stored tree. Anything malformed is dropped; an empty or unreadable document gives the default tree. */
export function cleanCategories(raw: unknown): CategoryNode[] {
  const list = raw && typeof raw === "object" ? (raw as { categories?: unknown }).categories : undefined;
  if (!Array.isArray(list)) return DEFAULT_CATEGORIES.map(cloneNode);
  const seen = new Set<string>();
  const out: CategoryNode[] = [];
  for (const c of list.slice(0, MAX_CATEGORIES)) {
    const o = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const id = text(o.id, 40);
    const label = text(o.label, 40);
    if (!ID_RE.test(id) || !label || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const subSeen = new Set<string>();
    const subcategories: Subcategory[] = [];
    for (const s of (Array.isArray(o.subcategories) ? o.subcategories : []).slice(0, MAX_SUBCATEGORIES)) {
      const so = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
      const sid = text(so.id, 40);
      const slabel = text(so.label, 40);
      if (!ID_RE.test(sid) || !slabel || subSeen.has(sid.toLowerCase())) continue;
      subSeen.add(sid.toLowerCase());
      subcategories.push({ id: sid, label: slabel });
    }
    out.push({ id, label, short: text(o.short, 24) || label.slice(0, 24), subcategories });
  }
  return out.length ? out : DEFAULT_CATEGORIES.map(cloneNode);
}

const cloneNode = (c: CategoryNode): CategoryNode => ({ ...c, subcategories: c.subcategories.map((s) => ({ ...s })) });

/** A product's category and subcategory must exist in the tree, and the subcategory must belong to that category. */
export function checkProductCategory(tree: readonly CategoryNode[], category: string, subcategory: string): { ok: true } | { ok: false; error: string } {
  const node = tree.find((c) => c.id === category);
  if (!node) return { ok: false, error: "Choose a category." };
  if (subcategory && !node.subcategories.some((s) => s.id === subcategory)) return { ok: false, error: "That subcategory does not belong to the chosen category." };
  return { ok: true };
}

// Pure duplicate classification. Never merges on its own: only 'exact' (barcode, or the full normalised key) is safe to
// treat as the same product; 'possible' always needs a human confirmation; a different size or shade is a different product.
import { catalogMatchKey, normalizeBarcode, normalizeFields, normalizeName, normalizeSize, normalizeVariant } from "./matchKey";

export const NAME_SIMILARITY_THRESHOLD = 0.75;

export interface MatchCandidate {
  brand: string;
  name: string;
  variant?: string | null;
  size?: string | null;
  barcode?: string | null;
}

export interface ExistingVariantLike {
  id: string;
  label: string;
}

/** A catalogue product as the matcher reads it (build with productLike from a Firestore doc). */
export interface ExistingProduct {
  id: string;
  brand: string;
  name: string;
  variant?: string | null;
  size?: string | null;
  barcode?: string | null;
  mrp?: number;
  picture?: string | null;
  variants?: ExistingVariantLike[];
}

export type MatchKind = "exact" | "possible" | "none";
export type MatchReason = "barcode" | "key" | "similar-name";

export interface MatchedEntry {
  product: ExistingProduct;
  /** Set when the candidate matched one option (size/shade) of a product that lists options. */
  variantId: string | null;
  reason: MatchReason;
  score: number;
}

export interface MatchResult {
  kind: MatchKind;
  product?: ExistingProduct;
  variantId?: string | null;
  candidates: MatchedEntry[];
}

const tokens = (s: string): string[] => s.split(" ").filter(Boolean);

/** Dice coefficient over name tokens (order-free, 0..1). */
export function nameSimilarity(a: string, b: string): number {
  const x = tokens(normalizeName(a));
  const y = tokens(normalizeName(b));
  if (!x.length || !y.length) return 0;
  const pool = new Map<string, number>();
  for (const t of y) pool.set(t, (pool.get(t) ?? 0) + 1);
  let common = 0;
  for (const t of x) {
    const n = pool.get(t) ?? 0;
    if (n > 0) { common++; pool.set(t, n - 1); }
  }
  return (2 * common) / (x.length + y.length);
}

interface Entry {
  variantId: string | null;
  variant: string;
  size: string;
}

/** The product's own line plus one entry per listed option; an option label that is a size ("50 ml") fills size, else variant. */
function entriesOf(p: ExistingProduct, candidateHasSizeOrVariant: boolean): Entry[] {
  const own = { variantId: null, ...ownFields(p) };
  // A product that lists options has no real "own" line to match a sized candidate against (unless it states its own size/shade).
  const out: Entry[] = (p.variants ?? []).length && candidateHasSizeOrVariant && !own.size && !own.variant ? [] : [own];
  for (const v of p.variants ?? []) {
    const size = normalizeSize(v.label);
    out.push({ variantId: v.id, size, variant: size ? "" : normalizeVariant(v.label) });
  }
  return out;
}

function ownFields(p: ExistingProduct): { variant: string; size: string } {
  const f = normalizeFields({ brand: p.brand, name: p.name, variant: p.variant, size: p.size });
  return { variant: f.variant, size: f.size };
}

export function classifyMatch(candidate: MatchCandidate, existing: ExistingProduct[]): MatchResult {
  const cf = normalizeFields(candidate);
  const cBarcode = normalizeBarcode(candidate.barcode);
  const cKey = catalogMatchKey(candidate);
  const found: MatchedEntry[] = [];

  for (const p of existing) {
    const pf = normalizeFields({ brand: p.brand, name: p.name, variant: p.variant, size: p.size });
    if (!cf.brand || cf.brand !== pf.brand) continue; // different (or unknown) brand: never a match
    const pBarcode = normalizeBarcode(p.barcode);
    const barcodesDiffer = !!cBarcode && !!pBarcode && cBarcode !== pBarcode;

    if (cBarcode && pBarcode && cBarcode === pBarcode) {
      found.push({ product: p, variantId: null, reason: "barcode", score: 1 });
      continue;
    }
    const sim = nameSimilarity(candidate.name, p.name);
    let best: MatchedEntry | null = null;
    for (const e of entriesOf(p, !!(cf.size || cf.variant))) {
      const entryKey = [pf.brand, pf.name, e.variant, e.size].join("|");
      let hit: MatchedEntry | null = null;
      if (entryKey === cKey) {
        // Same normalised fields. Two different barcodes mean two different packs, so do not auto-merge.
        hit = { product: p, variantId: e.variantId, reason: "key", score: barcodesDiffer ? 0.9 : 1 };
        if (barcodesDiffer) hit = { ...hit, reason: "similar-name" };
      } else if (!barcodesDiffer && sim >= NAME_SIMILARITY_THRESHOLD) {
        // A field that is known on both sides and differs means a different product (150 ml vs 250 ml, shade 02 vs 03).
        const sizeConflict = !!cf.size && !!e.size && cf.size !== e.size;
        const variantConflict = !!cf.variant && !!e.variant && cf.variant !== e.variant;
        if (!sizeConflict && !variantConflict) hit = { product: p, variantId: e.variantId, reason: "similar-name", score: sim * 0.99 };
      }
      if (hit && (!best || hit.score > best.score)) best = hit;
    }
    if (best) found.push(best);
  }

  found.sort((a, b) => b.score - a.score);
  const top = found[0];
  if (!top) return { kind: "none", candidates: [] };
  const exact = found.filter((f) => f.reason === "barcode" || f.reason === "key");
  if (exact.length) return { kind: "exact", product: exact[0].product, variantId: exact[0].variantId, candidates: found };
  return { kind: "possible", product: top.product, variantId: top.variantId, candidates: found };
}

/** What a vendor may see of a catalogue product. Nothing internal, no stock, no other vendor, no prices but MRP. */
export interface PublicProduct {
  id: string;
  brand: string;
  name: string;
  variant: string | null;
  size: string | null;
  mrp: number;
  picture: string | null;
  variants: { id: string; label: string }[];
}

export function toPublicProduct(p: ExistingProduct): PublicProduct {
  return {
    id: p.id,
    brand: p.brand,
    name: p.name,
    variant: p.variant ? p.variant : null,
    size: p.size ? p.size : null,
    mrp: typeof p.mrp === "number" && p.mrp > 0 ? p.mrp : 0,
    picture: p.picture ? p.picture : null,
    variants: (p.variants ?? []).map((v) => ({ id: v.id, label: v.label })),
  };
}

/** Builds an ExistingProduct from a raw products/{id} document. Field names follow the admin product record. */
export function productLike(id: string, d: Record<string, unknown>, mrp: number): ExistingProduct {
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  const variants = Array.isArray(d.variants)
    ? d.variants.flatMap((v) => {
        const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
        return typeof o.id === "string" && typeof o.label === "string" ? [{ id: o.id, label: o.label }] : [];
      })
    : [];
  return {
    id,
    brand: str(d.brand),
    name: str(d.productName) || str(d.name),
    variant: str(d.variant) || null,
    size: str(d.size) || null,
    barcode: str(d.barcode) || null,
    mrp,
    picture: Array.isArray(d.pictures) && typeof d.pictures[0] === "string" ? d.pictures[0] : null,
    variants,
  };
}

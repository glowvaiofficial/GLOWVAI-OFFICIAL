// Catalogue match + attach logic with the database injected, so the rules are unit-tested without Firestore.
// The routes wire these to real Firestore queries/transactions. Vendor id always comes from the caller (the token).
import { productMrp, MAX_STOCK, PRODUCT_ID_RE, type Result } from "../vendor/validation";
import { readProductVariants, VARIANT_ID_PATTERN } from "../shop/variants";
import { isAttachable } from "./types";
import { classifyMatch, productLike, type ExistingProduct, type MatchCandidate, type MatchResult } from "./findMatches";
import { catalogMatchKey, normalizeBarcode, normalizeBrand } from "./matchKey";

type Doc = Record<string, unknown>;
export interface Row { id: string; data: Doc }

/** Bounded queries. Each implementation must apply its own small limit (see the *_LIMIT constants). */
export interface CatalogReader {
  byBarcode(barcode: string): Promise<Row[]>;
  byMatchKey(key: string): Promise<Row[]>;
  /** Products of one brand: `brandKey` equals the normalised brand, plus legacy docs whose raw brand text equals `rawBrand`. */
  byBrand(brandKey: string, rawBrand: string): Promise<Row[]>;
}
export const BARCODE_LIMIT = 5;
export const KEY_LIMIT = 5;
export const BRAND_LIMIT = 40;

const field = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

export interface MatchInput {
  brand: string;
  name: string;
  variant: string;
  size: string;
  barcode: string | null;
}

export function parseMatchBody(body: unknown): Result<MatchInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body", error: "Send the product details." };
  const b = body as Doc;
  const brand = field(b.brand, 80);
  if (brand.length < 2) return { ok: false, field: "brand", error: "The brand must be 2 to 80 characters." };
  const name = field(b.name, 120);
  if (name.length < 2) return { ok: false, field: "name", error: "The product name must be 2 to 120 characters." };
  const variant = field(b.variant, 60);
  const size = field(b.size, 40);
  let barcode: string | null = null;
  if (b.barcode !== undefined && b.barcode !== null && b.barcode !== "") {
    barcode = normalizeBarcode(b.barcode);
    if (!barcode) return { ok: false, field: "barcode", error: "The barcode must be 8, 12, 13 or 14 digits, or leave it empty." };
  }
  return { ok: true, value: { brand, name, variant, size, barcode } };
}

/** Looks the candidate up: barcode and key queries first, then a bounded brand query for "possible" matches. Only APPROVED + PUBLISHED products count. */
export async function findCatalogMatch(reader: CatalogReader, c: MatchCandidate): Promise<MatchResult> {
  const rows = new Map<string, Row>();
  const add = (list: Row[]) => { for (const r of list) if (isAttachable(r.data)) rows.set(r.id, r); };
  const barcode = normalizeBarcode(c.barcode);
  if (barcode) add(await reader.byBarcode(barcode));
  add(await reader.byMatchKey(catalogMatchKey(c)));
  const brandKey = normalizeBrand(c.brand);
  if (brandKey) add(await reader.byBrand(brandKey, c.brand.trim()));
  const products: ExistingProduct[] = [...rows.values()].map((r) => productLike(r.id, r.data, productMrp(r.data)));
  return classifyMatch(c, products);
}

// ── attach ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface AttachInput {
  productId: string;
  variantId: string | null;
  stock: number;
  available: boolean;
}

const ATTACH_KEYS = new Set(["productId", "variantId", "stock", "available"]);

/** Strict: only these four fields. Price-like fields get their own refusal, any other unknown field is refused too. */
export function parseAttach(body: unknown): Result<AttachInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body", error: "Send the product and stock." };
  const b = body as Doc;
  for (const k of Object.keys(b)) {
    if (ATTACH_KEYS.has(k)) continue;
    if (/price|mrp|discount|payout|override|margin|cost|vendor|uid/i.test(k)) return { ok: false, field: k, error: "Prices are set by GlowVai. Send only the product, stock and availability." };
    return { ok: false, field: k, error: "That field is not accepted here." };
  }
  const productId = typeof b.productId === "string" ? b.productId.trim() : "";
  if (!PRODUCT_ID_RE.test(productId)) return { ok: false, field: "productId", error: "Choose a valid product." };
  let variantId: string | null = null;
  if (b.variantId !== undefined && b.variantId !== null) {
    if (typeof b.variantId !== "string" || !VARIANT_ID_PATTERN.test(b.variantId)) return { ok: false, field: "variantId", error: "That option is not valid." };
    variantId = b.variantId;
  }
  if (typeof b.stock !== "number" || !Number.isInteger(b.stock) || b.stock < 0 || b.stock > MAX_STOCK) {
    return { ok: false, field: "stock", error: `Stock must be a whole number from 0 to ${MAX_STOCK}.` };
  }
  if (typeof b.available !== "boolean") return { ok: false, field: "available", error: "Say whether the product is available." };
  return { ok: true, value: { productId, variantId, stock: b.stock, available: b.available } };
}

/** The operations an attach needs inside one transaction. The vendor's inventory path is fixed by the caller; products are read-only. */
export interface AttachTx {
  readProduct(productId: string): Promise<Doc | null>;
  readLine(key: string): Promise<Doc | null>;
  writeLine(key: string, patch: Doc): void;
}

export type AttachRefusal = "PRODUCT_NOT_PUBLISHED" | "INVALID_VARIANT";
export class AttachRefused extends Error {
  readonly code: AttachRefusal;
  constructor(code: AttachRefusal, message: string) {
    super(message);
    this.code = code;
  }
}

export const lineKey = (productId: string, variantId: string | null): string => (variantId ? `${productId}::${variantId}` : productId);

/** Creates or updates this vendor's own stock line. Writes stock, availability and timestamps only; never a price, never a product. */
export async function attachInTransaction(tx: AttachTx, input: AttachInput, now: number): Promise<Doc> {
  const product = await tx.readProduct(input.productId);
  if (!product || !isAttachable(product)) throw new AttachRefused("PRODUCT_NOT_PUBLISHED", "This product is not on sale on GlowVai.");
  if (input.variantId) {
    const read = readProductVariants(product.variants);
    if (!read.ok || !read.variants) throw new AttachRefused("INVALID_VARIANT", "This product has no options. Set its stock on the product line.");
    if (!read.variants.some((v) => v.id === input.variantId)) throw new AttachRefused("INVALID_VARIANT", "That option is not one of this product's options.");
  }
  const key = lineKey(input.productId, input.variantId);
  const prev = await tx.readLine(key);
  const prevStock = Number(prev?.stock) || 0;
  const prevRestock = Number(prev?.lastRestockedAt) || 0;
  const patch: Doc = {
    productId: input.productId,
    variantId: input.variantId,
    stock: input.stock,
    isAvailable: input.available,
    updatedAt: now,
    lastRestockedAt: !prev || input.stock > prevStock || !prevRestock ? now : prevRestock,
  };
  if (!prev) patch.source = "catalog_attach";
  tx.writeLine(key, patch);
  return patch;
}

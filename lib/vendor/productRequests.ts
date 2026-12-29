// Vendor requests for products that are not in the GlowVai catalogue. Pure functions: validation, the status enum the
// admin team works from, the vendor's view of a request, and the daily cap. The Firestore writes live in the route.
//
// Document: productRequests/{id}, written only by POST /api/vendor/product-requests. Staff review it in the admin panel
// and set `status` and `staffNote`. Fields the vendor app reads back: id, name, brand, category, mrp, barcode,
// pictureUrls, reason, status, staffNote, createdAt, updatedAt. Internal fields (vendorUid, dayKey) never leave here.
import { STORE_CATEGORIES, type Result, type StoreCategory } from "./validation";
import { scrubContact } from "./orders";
import { STORE_CATEGORY_OF, parseAttributes } from "../catalog/options";
import { isOwnImageUrl } from "../catalog/imageUpload";

/** Status the admin team sets. PENDING is the state of a new request. NEEDS_INFO asks the vendor for more detail. */
export const PRODUCT_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "NEEDS_INFO"] as const;
export type ProductRequestStatus = (typeof PRODUCT_REQUEST_STATUSES)[number];

/** Hosts a picture URL may use. Exact host match, https only, no credentials, default port only. */
export const PICTURE_HOSTS = ["images.unsplash.com", "firebasestorage.googleapis.com", "storage.googleapis.com"] as const;
export const MAX_PICTURES = 3;
export const DAILY_REQUEST_CAP = 5;
export const MAX_REQUEST_MRP = 1_000_000;
export const MAX_OPENING_STOCK = 100_000;
const PICTURE_URL_MAX = 500;
export const MAX_SHADES = 30;

export interface ProductRequestInput {
  name: string;
  brand: string;
  category: StoreCategory;
  mrp: number;
  barcode: string | null;
  pictureUrls: string[];
  reason: string;
  /** Optional catalogue fields (Stage 2). Present only when the vendor sent them, so older callers get the same shape as before. */
  size?: string;
  variant?: string;
  tagline?: string;
  subcategory?: string;
  /** Optional wizard fields (Stage 5). */
  description?: string;
  ingredientList?: string;
  manufacturer?: string;
  attributes?: Record<string, string[]>;
  shades?: string[];
  /** Optional opening shelf for the vendor's own inventory line, created when the team approves the request. */
  openingStock?: number;
  openingAvailable?: boolean;
  /** The vendor has seen the "possible match" list and still wants a new product. */
  confirmNew?: true;
}

/** True when the request carries any Stage 2 field. Only then does the route look the product up in the catalogue first. */
export const usesCatalogFields = (i: ProductRequestInput): boolean => i.size !== undefined || i.variant !== undefined || i.tagline !== undefined || i.subcategory !== undefined || i.confirmNew === true;

const fail = (field: string, error: string): { ok: false; error: string; field: string } => ({ ok: false, error, field });
const clean = (v: unknown): string => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/** True only for an https URL on one of PICTURE_HOSTS, with no credentials and no non-default port. */
export function pictureUrlAllowed(raw: string): boolean {
  if (raw.length > PICTURE_URL_MAX) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  if (url.port) return false;
  if ((PICTURE_HOSTS as readonly string[]).includes(url.hostname.toLowerCase())) return true;
  // Pictures uploaded through the wizard (/api/shop/catalog-image/<id> on our own host). Nothing else on our host is allowed.
  return isOwnImageUrl(raw);
}

export function parseProductRequest(body: unknown): Result<ProductRequestInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("body", "Send the product details.");
  const b = body as Record<string, unknown>;

  const name = clean(b.name);
  if (name.length < 2 || name.length > 120) return fail("name", "The product name must be 2 to 120 characters.");
  const brand = clean(b.brand);
  if (brand.length < 2 || brand.length > 80) return fail("brand", "The brand must be 2 to 80 characters.");

  let category = typeof b.category === "string" ? b.category.trim().toLowerCase() : "";
  // The wizard sends its own category ids (cosmetics, body-care, ...): map them to the stored StoreCategory ids.
  if (!(STORE_CATEGORIES as readonly string[]).includes(category) && Object.hasOwn(STORE_CATEGORY_OF, category)) category = STORE_CATEGORY_OF[category];
  if (!(STORE_CATEGORIES as readonly string[]).includes(category)) return fail("category", "Choose the category this product belongs to.");

  const mrp = b.mrp;
  if (typeof mrp !== "number" || !Number.isInteger(mrp) || mrp < 1 || mrp > MAX_REQUEST_MRP) {
    return fail("mrp", `The MRP must be a whole rupee amount from 1 to ${MAX_REQUEST_MRP}.`);
  }

  let barcode: string | null = null;
  if (b.barcode !== undefined && b.barcode !== null && b.barcode !== "") {
    const code = typeof b.barcode === "string" ? b.barcode.trim() : "";
    if (!/^\d{8,14}$/.test(code)) return fail("barcode", "The barcode must be 8 to 14 digits, or leave it empty.");
    barcode = code;
  }

  const pictureUrls: string[] = [];
  if (b.pictureUrls !== undefined && b.pictureUrls !== null) {
    if (!Array.isArray(b.pictureUrls)) return fail("pictureUrls", "Pictures must be a list of web addresses.");
    if (b.pictureUrls.length > MAX_PICTURES) return fail("pictureUrls", `Add up to ${MAX_PICTURES} pictures.`);
    for (const raw of b.pictureUrls) {
      const url = typeof raw === "string" ? raw.trim() : "";
      if (!pictureUrlAllowed(url)) return fail("pictureUrls", "Pictures must be https links from an image host GlowVai accepts.");
      if (!pictureUrls.includes(url)) pictureUrls.push(url);
    }
  }

  const reason = clean(b.reason);
  if (reason.length < 10 || reason.length > 500) return fail("reason", "Tell us why this product should be added, in 10 to 500 characters.");

  const value: ProductRequestInput = { name, brand, category: category as StoreCategory, mrp, barcode, pictureUrls, reason };
  for (const [key, max] of [["size", 40], ["variant", 60], ["tagline", 120], ["subcategory", 60]] as const) {
    const raw = b[key];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw !== "string") return fail(key, `The ${key} must be text.`);
    const text = clean(raw);
    if (text.length > max) return fail(key, `The ${key} can be up to ${max} characters.`);
    if (text) value[key] = text;
  }
  for (const [key, max] of [["description", 1000], ["ingredientList", 3000], ["manufacturer", 200]] as const) {
    const raw = b[key];
    if (raw === undefined || raw === null || raw === "") continue;
    if (typeof raw !== "string") return fail(key, `The ${key} must be text.`);
    const text = key === "manufacturer" ? clean(raw) : raw.trim().replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n");
    if (text.length > max) return fail(key, `The ${key} can be up to ${max} characters.`);
    if (text) value[key] = text;
  }
  if (b.attributes !== undefined && b.attributes !== null) {
    const a = parseAttributes(b.attributes);
    if (!a.ok) return fail("attributes", a.error);
    if (Object.keys(a.value).length) value.attributes = a.value;
  }
  if (b.shades !== undefined && b.shades !== null) {
    if (!Array.isArray(b.shades)) return fail("shades", "Shades must be a list.");
    if (b.shades.length > MAX_SHADES) return fail("shades", `Add up to ${MAX_SHADES} shades.`);
    const shades: string[] = [];
    for (const raw of b.shades) {
      const t = typeof raw === "string" ? clean(raw) : "";
      if (!t || t.length > 40) return fail("shades", "Each shade must be text of 1 to 40 characters.");
      if (!shades.some((x) => x.toLowerCase() === t.toLowerCase())) shades.push(t);
    }
    if (shades.length) value.shades = shades;
  }
  if (b.openingStock !== undefined && b.openingStock !== null) {
    const n = b.openingStock;
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > MAX_OPENING_STOCK) return fail("openingStock", `The opening stock must be a whole number from 0 to ${MAX_OPENING_STOCK}.`);
    value.openingStock = n;
  }
  if (b.openingAvailable !== undefined && b.openingAvailable !== null) {
    if (typeof b.openingAvailable !== "boolean") return fail("openingAvailable", "openingAvailable must be true or false.");
    value.openingAvailable = b.openingAvailable;
  }
  if (b.confirmNew !== undefined && b.confirmNew !== null) {
    if (typeof b.confirmNew !== "boolean") return fail("confirmNew", "confirmNew must be true or false.");
    if (b.confirmNew) value.confirmNew = true;
  }

  return { ok: true, value };
}

const REQUEST_ID = /^PR-[A-Z0-9]{4,40}$/;

/** The store's answer to a request that came back with a question: a few words, and optionally more pictures. */
export function parseRequestAnswer(body: unknown): { ok: true; value: { requestId: string; answer: string; pictureUrls: string[] } } | { ok: false; field: string; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const requestId = typeof b.requestId === "string" ? b.requestId : "";
  if (!REQUEST_ID.test(requestId)) return { ok: false, field: "requestId", error: "That request could not be found." };
  const answer = clean(b.answer);
  if (answer.length < 3 || answer.length > 500) return { ok: false, field: "answer", error: "Write your answer in 3 to 500 characters." };
  const list = b.pictureUrls ?? [];
  if (!Array.isArray(list) || list.length > MAX_PICTURES) return { ok: false, field: "pictureUrls", error: `Add up to ${MAX_PICTURES} pictures.` };
  const pictureUrls: string[] = [];
  for (const raw of list) {
    const url = typeof raw === "string" ? raw.trim() : "";
    if (!pictureUrlAllowed(url)) return { ok: false, field: "pictureUrls", error: "Pictures must be https links from an image host GlowVai accepts." };
    if (!pictureUrls.includes(url)) pictureUrls.push(url);
  }
  return { ok: true, value: { requestId, answer, pictureUrls } };
}

/** What to write for an answer, or null when the request does not wait for one. New pictures replace the oldest beyond the limit. */
export function planRequestAnswer(d: Record<string, unknown>, answer: string, pictureUrls: string[], now: number): Record<string, unknown> | null {
  if (normaliseStatus(d.status) !== "NEEDS_INFO") return null;
  const old = Array.isArray(d.pictureUrls) ? d.pictureUrls.filter((u): u is string => typeof u === "string") : [];
  return { status: "PENDING", vendorAnswer: answer, vendorAnsweredAt: now, updatedAt: now, pictureUrls: [...new Set([...pictureUrls, ...old])].slice(0, MAX_PICTURES) };
}

/** The status a request is shown with. Anything the admin team sets outside the enum is shown as PENDING. */
export function normaliseStatus(v: unknown): ProductRequestStatus {
  const s = typeof v === "string" ? v.toUpperCase() : "";
  return (PRODUCT_REQUEST_STATUSES as readonly string[]).includes(s) ? (s as ProductRequestStatus) : "PENDING";
}

const msOf = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export interface ProductRequestView {
  id: string;
  name: string;
  brand: string;
  category: string;
  mrp: number;
  barcode: string | null;
  pictureUrls: string[];
  reason: string;
  status: ProductRequestStatus;
  staffNote: string | null;
  createdAt: number;
  updatedAt: number;
  /** The store's own last answer to GlowVai's question, when it gave one. */
  vendorAnswer?: string;
  /** Only present when the request was sent with them. */
  size?: string;
  variant?: string;
  tagline?: string;
  subcategory?: string;
  description?: string;
  ingredientList?: string;
  manufacturer?: string;
  attributes?: Record<string, string[]>;
  shades?: string[];
}

function wizardExtras(d: Record<string, unknown>): Partial<Pick<ProductRequestView, "description" | "ingredientList" | "manufacturer" | "attributes" | "shades">> {
  const out: Partial<Pick<ProductRequestView, "description" | "ingredientList" | "manufacturer" | "attributes" | "shades">> = {};
  for (const k of ["description", "ingredientList", "manufacturer"] as const) if (typeof d[k] === "string" && d[k]) out[k] = d[k] as string;
  if (Array.isArray(d.shades) && d.shades.length) out.shades = d.shades.filter((x): x is string => typeof x === "string");
  if (d.attributes && typeof d.attributes === "object" && !Array.isArray(d.attributes)) {
    const a: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(d.attributes as Record<string, unknown>)) if (Array.isArray(v)) a[k] = v.filter((x): x is string => typeof x === "string");
    if (Object.keys(a).length) out.attributes = a;
  }
  return out;
}

/** The vendor's view of one request: an allow-list of fields. The staff note is scrubbed of contact details. */
export function toRequestView(id: string, d: Record<string, unknown>): ProductRequestView {
  const note = typeof d.staffNote === "string" ? scrubContact(d.staffNote.trim()) : "";
  const extra: Partial<Pick<ProductRequestView, "size" | "variant" | "tagline" | "subcategory">> = {};
  for (const k of ["size", "variant", "tagline", "subcategory"] as const) if (clean(d[k])) extra[k] = clean(d[k]);
  return {
    id: typeof d.id === "string" ? d.id : id,
    name: clean(d.name),
    brand: clean(d.brand),
    category: typeof d.category === "string" ? d.category : "",
    mrp: msOf(d.mrp),
    barcode: typeof d.barcode === "string" && d.barcode ? d.barcode : null,
    pictureUrls: Array.isArray(d.pictureUrls) ? d.pictureUrls.filter((u): u is string => typeof u === "string") : [],
    reason: typeof d.reason === "string" ? d.reason : "",
    status: normaliseStatus(d.status),
    staffNote: note || null,
    createdAt: msOf(d.createdAt),
    updatedAt: msOf(d.updatedAt),
    ...(clean(d.vendorAnswer) ? { vendorAnswer: clean(d.vendorAnswer) } : {}),
    ...extra,
    ...wizardExtras(d),
  };
}

/** Newest first. */
export const byNewestRequest = (a: ProductRequestView, b: ProductRequestView) => b.createdAt - a.createdAt;

/** IST calendar day (UTC+05:30) of a timestamp, as YYYY-MM-DD. The daily cap resets at IST midnight. */
export function istDayKey(ms: number): string {
  return new Date(Math.floor((ms + 5.5 * 3_600_000) / 86_400_000) * 86_400_000).toISOString().slice(0, 10);
}

/** Whether one more request fits today, given how many were already sent today. */
export const dailyRequestAllowed = (sentToday: number): boolean => sentToday < DAILY_REQUEST_CAP;

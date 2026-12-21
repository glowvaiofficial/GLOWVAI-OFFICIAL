// Vendor "change request" for a shared catalogue product, with the database injected so the rules are unit-tested without Firestore.
// A vendor never edits a shared product: this only records a request for the GlowVai team. Nothing here writes to `products`.
import { PRODUCT_ID_RE, type Result } from "../vendor/validation";
import { VARIANT_ID_PATTERN } from "../shop/variants";
import { istDayKey } from "../vendor/productRequests";
import { isAttachable } from "./types";

type Doc = Record<string, unknown>;

export const CHANGE_FIELDS = ["mrp", "name", "size", "barcode", "image", "other"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];
export const DAILY_CHANGE_CAP = 5;
export const CHANGE_LIST_LIMIT = 50;
const CURRENT_MAX = 200;
const PROPOSED_MAX = 500;
const REASON_MAX = 500;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/;

export interface ChangeRequestInput {
  productId: string;
  variantId: string | null;
  field: ChangeField;
  currentValue: string | null;
  proposedValue: string;
  reason: string;
}

const KEYS = new Set(["productId", "variantId", "field", "currentValue", "proposedValue", "reason"]);

function text(v: unknown, name: string, max: number, required: boolean): Result<string | null> {
  if (v === undefined || v === null || v === "") return required ? { ok: false, field: name, error: `Add the ${name === "proposedValue" ? "correct value" : name}.` } : { ok: true, value: null };
  if (typeof v !== "string") return { ok: false, field: name, error: "That must be text." };
  const t = v.trim();
  if (!t) return required ? { ok: false, field: name, error: `Add the ${name === "proposedValue" ? "correct value" : name}.` } : { ok: true, value: null };
  if (CONTROL_RE.test(t)) return { ok: false, field: name, error: "That contains characters that are not allowed." };
  if (t.length > max) return { ok: false, field: name, error: `Keep that to ${max} characters or fewer.` };
  return { ok: true, value: t };
}

/** Strict: unknown keys (including any vendor id) are refused; the vendor is always the token's uid. */
export function parseChangeRequest(body: unknown): Result<ChangeRequestInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, field: "body", error: "Send the change you want." };
  const b = body as Doc;
  for (const k of Object.keys(b)) if (!KEYS.has(k)) return { ok: false, field: k, error: "That field is not accepted here." };
  const productId = typeof b.productId === "string" ? b.productId.trim() : "";
  if (!PRODUCT_ID_RE.test(productId)) return { ok: false, field: "productId", error: "Choose a valid product." };
  let variantId: string | null = null;
  if (b.variantId !== undefined && b.variantId !== null) {
    if (typeof b.variantId !== "string" || !VARIANT_ID_PATTERN.test(b.variantId)) return { ok: false, field: "variantId", error: "That option is not valid." };
    variantId = b.variantId;
  }
  if (typeof b.field !== "string" || !(CHANGE_FIELDS as readonly string[]).includes(b.field)) return { ok: false, field: "field", error: "Choose what needs to change." };
  const cur = text(b.currentValue, "currentValue", CURRENT_MAX, false);
  if (!cur.ok) return cur;
  const proposed = text(b.proposedValue, "proposedValue", PROPOSED_MAX, true);
  if (!proposed.ok) return proposed;
  const reason = text(b.reason, "reason", REASON_MAX, true);
  if (!reason.ok) return reason;
  return { ok: true, value: { productId, variantId, field: b.field as ChangeField, currentValue: cur.value, proposedValue: proposed.value as string, reason: reason.value as string } };
}

export type ChangeRefusal = "NOT_FOUND" | "PRODUCT_NOT_PUBLISHED" | "NOT_STOCKED" | "DAILY_LIMIT" | "ALREADY_OPEN";
export class ChangeRefused extends Error {
  readonly code: ChangeRefusal;
  constructor(code: ChangeRefusal) {
    super(code);
    this.code = code;
  }
}

/** What one submit needs inside a transaction. Products are read-only; the only writes are the request and the day counter. */
export interface ChangeTx {
  readProduct(productId: string): Promise<Doc | null>;
  /** Whether THIS vendor has a stock line for the product (and the option, when one is given). */
  stocksProduct(productId: string, variantId: string | null): Promise<boolean>;
  readDayCount(dayKey: string): Promise<number>;
  /** Whether this vendor already has a PENDING request for (product, field). */
  hasOpen(productId: string, field: ChangeField): Promise<boolean>;
  writeRequest(doc: Doc): void;
  writeDayCount(dayKey: string, count: number): void;
}

/** Checks product, stock ownership, the daily cap and the open-request rule, then writes the request. Returns the stored document. */
export async function submitChangeRequest(tx: ChangeTx, vendorId: string, input: ChangeRequestInput, now: number): Promise<Doc> {
  const product = await tx.readProduct(input.productId);
  if (!product) throw new ChangeRefused("NOT_FOUND");
  if (!isAttachable(product)) throw new ChangeRefused("PRODUCT_NOT_PUBLISHED");
  if (!(await tx.stocksProduct(input.productId, input.variantId))) throw new ChangeRefused("NOT_STOCKED");
  const dayKey = istDayKey(now);
  const sent = await tx.readDayCount(dayKey);
  if (sent >= DAILY_CHANGE_CAP) throw new ChangeRefused("DAILY_LIMIT");
  if (await tx.hasOpen(input.productId, input.field)) throw new ChangeRefused("ALREADY_OPEN");
  const doc: Doc = {
    vendorId,
    productId: input.productId,
    ...(input.variantId ? { variantId: input.variantId } : {}),
    field: input.field,
    ...(input.currentValue ? { currentValue: input.currentValue } : {}),
    proposedValue: input.proposedValue,
    reason: input.reason,
    status: "PENDING",
    createdAt: now,
    decidedAt: null,
    decidedBy: null,
    decisionNote: null,
  };
  tx.writeRequest(doc);
  tx.writeDayCount(dayKey, sent + 1);
  return doc;
}

export interface ChangeRequestView {
  id: string;
  productId: string;
  variantId: string | null;
  field: string;
  currentValue: string | null;
  proposedValue: string;
  reason: string;
  status: string;
  createdAt: number;
  decidedAt: number | null;
  decisionNote: string | null;
}

/** The vendor-facing shape. Never includes vendorId or the admin's uid (decidedBy). */
export function toChangeView(id: string, d: Doc): ChangeRequestView {
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    id,
    productId: s(d.productId) ?? "",
    variantId: s(d.variantId),
    field: s(d.field) ?? "other",
    currentValue: s(d.currentValue),
    proposedValue: s(d.proposedValue) ?? "",
    reason: s(d.reason) ?? "",
    status: s(d.status) ?? "PENDING",
    createdAt: Number(d.createdAt) || 0,
    decidedAt: typeof d.decidedAt === "number" ? d.decidedAt : null,
    decisionNote: s(d.decisionNote),
  };
}

/** Only this vendor's own requests, newest first, at most CHANGE_LIST_LIMIT. Defence in depth on top of the query filter. */
export function ownNewest(vendorId: string, rows: { id: string; data: Doc }[]): ChangeRequestView[] {
  return rows
    .filter((r) => r.data.vendorId === vendorId)
    .map((r) => toChangeView(r.id, r.data))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, CHANGE_LIST_LIMIT);
}

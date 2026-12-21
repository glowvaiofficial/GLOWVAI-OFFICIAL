// Writer for the per-line settlement records (Stage 4). OFF by default.
//
// Writes only when admin_config/catalogPricing has recordLineSettlements === true. Records go to
// orderLineSettlements/{orderId}__{lineKey} (and ...__adj__{requestId} for refund adjustments) with create-only
// semantics, so a rerun never overwrites anything. Never throws into the caller: failures are logged without personal data.
// It does not touch orders, stock, payouts or any existing record. Server-only collection (rules unchanged).
import { normalizeSettings, type CatalogPricingSettings } from "./catalogPricing";
import {
  SETTLEMENT_COLLECTION,
  adjustmentDocId,
  allocateProRata,
  buildLineRecord,
  buildRefundAdjustment,
  lineKeyFor,
  type LineRecord,
  type RefundAdjustmentRecord,
} from "./lineSettlement";

type Doc = Record<string, unknown>;

export interface SettlementDeps {
  readConfig(): Promise<Doc | null>;
  readOrder(orderId: string): Promise<Doc | null>;
  readProducts(ids: string[]): Promise<Map<string, Doc>>;
  /** All settlement docs of one order (lines and adjustments). */
  listForOrder(orderId: string): Promise<Doc[]>;
  /** Create-only. Returns true when created, false when the doc already existed (never overwrites). */
  createIfAbsent(id: string, data: Doc): Promise<boolean>;
  now(): number;
}

export type SettlementResult =
  | { skipped: true; reason: "FLAG_OFF" | "NOT_DELIVERED" | "NO_ORDER" | "NO_VENDOR" | "NO_LINE_RECORDS" | "NOTHING_TO_REFUND" | "ERROR" }
  | { skipped: false; created: number; existing: number; unresolved: number; unallocatedPaise?: number };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const rupeesToPaise = (r: number): number => Math.round(r * 100);

/** The flag lives in the same admin doc as the pricing settings. Anything other than boolean true is off. */
export function flagOn(config: Doc | null): boolean {
  if (!config) return false;
  const box = config.value && typeof config.value === "object" ? (config.value as Doc) : null;
  return config.recordLineSettlements === true || box?.recordLineSettlements === true;
}

/** MRP of a line in paise: the order item's own mrp, else the variant's, else the product's. null = unknown (not guessed). */
export function resolveMrpPaise(item: Doc, product: Doc | undefined): number | null {
  const candidates: unknown[] = [item.mrp];
  if (product) {
    const variants = Array.isArray(product.variants) ? (product.variants as Doc[]) : [];
    const vid = str(item.variantId);
    const v = vid ? variants.find((x) => x && x.id === vid) : undefined;
    candidates.push(v?.mrp, product.mrp);
  }
  for (const c of candidates) {
    if (typeof c === "number" && Number.isFinite(c) && c > 0) return rupeesToPaise(c);
  }
  return null;
}

function logSafe(where: string, err: unknown): void {
  // No order data, no messages that could echo input: only the error class/code.
  const code = (err as { code?: unknown })?.code;
  console.error(`[line-settlement] ${where} failed`, typeof code === "string" || typeof code === "number" ? code : (err as Error)?.name ?? "UNKNOWN");
}

let defaults: SettlementDeps | null = null;
async function defaultDeps(): Promise<SettlementDeps> {
  if (defaults) return defaults;
  const { db } = await import("@/lib/shop/server");
  const { CATALOG_PRICING_DOC_PATH } = await import("./catalogPricing");
  let cache: { at: number; doc: Doc | null } | null = null;
  defaults = {
    async readConfig() {
      const t = Date.now();
      if (cache && t - cache.at < 60_000) return cache.doc; // at most one config read a minute per server instance
      const snap = await db().doc(CATALOG_PRICING_DOC_PATH).get();
      cache = { at: t, doc: snap.exists ? (snap.data() as Doc) : null };
      return cache.doc;
    },
    async readOrder(orderId) {
      const snap = await db().collection("orders").doc(orderId).get();
      return snap.exists ? (snap.data() as Doc) : null;
    },
    async readProducts(ids) {
      const out = new Map<string, Doc>();
      if (!ids.length) return out;
      const snaps = await db().getAll(...ids.map((id) => db().collection("products").doc(id)));
      for (const s of snaps) if (s.exists) out.set(s.id, s.data() as Doc);
      return out;
    },
    async listForOrder(orderId) {
      const snap = await db().collection(SETTLEMENT_COLLECTION).where("orderId", "==", orderId).limit(200).get();
      return snap.docs.map((d) => d.data() as Doc);
    },
    async createIfAbsent(id, data) {
      const ref = db().collection(SETTLEMENT_COLLECTION).doc(id);
      return db().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists) return false;
        tx.create(ref, data);
        return true;
      });
    },
    now: () => Date.now(),
  };
  return defaults;
}

async function settingsOf(config: Doc | null): Promise<CatalogPricingSettings> {
  return normalizeSettings(config);
}

/** Writes one record per delivered order line. Safe to call repeatedly. Never throws. */
export async function recordDeliveredOrderLines(orderId: string, injected?: SettlementDeps): Promise<SettlementResult> {
  try {
    const deps = injected ?? (await defaultDeps());
    const config = await deps.readConfig();
    if (!flagOn(config)) return { skipped: true, reason: "FLAG_OFF" };
    const order = await deps.readOrder(orderId);
    if (!order) return { skipped: true, reason: "NO_ORDER" };
    if (order.status !== "DELIVERED") return { skipped: true, reason: "NOT_DELIVERED" };
    const vendorId = str(order.vendorUid);
    if (!vendorId) return { skipped: true, reason: "NO_VENDOR" };
    const settings = await settingsOf(config);
    const items = (Array.isArray(order.items) ? order.items : []).filter((i): i is Doc => !!i && typeof i === "object");
    const products = await deps.readProducts([...new Set(items.map((i) => str(i.productId)).filter(Boolean))]);

    // Order-level discount (coupon/offer, rupees) is shared over the lines by line total so "paid" is after all discounts.
    const lineTotals = items.map((i) => rupeesToPaise(num(i.totalPrice)));
    const orderDiscount = rupeesToPaise(num(((order.pricing ?? {}) as Doc).discountAmount));
    const shares = allocateProRata(Math.min(orderDiscount, lineTotals.reduce((a, b) => a + b, 0)), lineTotals);

    let created = 0;
    let existing = 0;
    let unresolved = 0;
    const seen = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const productId = str(item.productId);
      const qty = Math.round(num(item.quantity));
      const mrpPaise = resolveMrpPaise(item, products.get(productId));
      const lineKey = lineKeyFor(productId, str(item.variantId) || null);
      if (!productId || mrpPaise === null || qty < 1 || seen.has(lineKey)) {
        unresolved += 1; // unknown MRP is never guessed; a duplicate key is left to the first line
        continue;
      }
      seen.add(lineKey);
      try {
        const sellingTotal = Math.max(0, lineTotals[i] - shares[i]);
        const record = buildLineRecord({
          orderId,
          lineKey,
          productId,
          variantId: str(item.variantId) || null,
          vendorId,
          qty,
          mrpPaise,
          sellingUnitPaise: Math.floor(sellingTotal / qty),
          sellingTotalPaise: sellingTotal,
          settings,
          nowMs: deps.now(),
        });
        (await deps.createIfAbsent(record.id, record as unknown as Doc)) ? (created += 1) : (existing += 1);
      } catch (err) {
        unresolved += 1;
        logSafe("line", err);
      }
    }
    return { skipped: false, created, existing, unresolved };
  } catch (err) {
    logSafe("delivered", err);
    return { skipped: true, reason: "ERROR" };
  }
}

export interface RefundLineInput {
  lineKey: string;
  refundedQty: number;
  refundedPaise: number;
}
export interface RefundRecordInput {
  /** The refund's request id: makes the write idempotent (a retried refund creates nothing new). */
  requestId: string;
  /** Total refunded for the order, in paise. */
  refundedPaise: number;
  /** Per-line detail when known (returns). Without it the refund is shared over the lines by what is still unrefunded. */
  lines?: RefundLineInput[];
  stockReturnNote?: string | null;
}

/** Appends refund adjustment records (never edits the original line records). Never throws. */
export async function recordRefundAdjustment(orderId: string, input: RefundRecordInput, injected?: SettlementDeps): Promise<SettlementResult> {
  try {
    const deps = injected ?? (await defaultDeps());
    const config = await deps.readConfig();
    if (!flagOn(config)) return { skipped: true, reason: "FLAG_OFF" };
    const docs = await deps.listForOrder(orderId);
    const lines = docs.filter((d) => d.kind === "LINE") as unknown as LineRecord[];
    if (!lines.length) return { skipped: true, reason: "NO_LINE_RECORDS" }; // not delivered yet / flag was off at delivery
    const adjustments = docs.filter((d) => d.kind === "REFUND_ADJUSTMENT") as unknown as RefundAdjustmentRecord[];
    const remaining = (l: LineRecord) => l.productSellingPaise + adjustments.filter((a) => a.adjustsId === l.id).reduce((s, a) => s + a.productSellingPaise, 0);

    let plan: RefundLineInput[];
    let unallocated = 0;
    if (input.lines?.length) {
      plan = input.lines;
    } else {
      const rem = lines.map(remaining);
      const pool = rem.reduce((a, b) => a + b, 0);
      const amount = Math.max(0, Math.min(Math.round(input.refundedPaise), pool));
      unallocated = Math.max(0, Math.round(input.refundedPaise) - amount); // delivery fee, tip etc. have no line
      const parts = allocateProRata(amount, rem);
      plan = lines.map((l, i) => ({ lineKey: l.lineKey, refundedQty: 0, refundedPaise: parts[i] }));
    }
    let created = 0;
    let existing = 0;
    let unresolved = 0;
    for (const p of plan) {
      const original = lines.find((l) => l.lineKey === p.lineKey);
      if (!original || (p.refundedQty === 0 && p.refundedPaise === 0)) {
        if (!original) unresolved += 1;
        continue;
      }
      try {
        const adj = buildRefundAdjustment(original, {
          refundedQty: p.refundedQty,
          refundedPaise: Math.min(p.refundedPaise, Math.max(0, remaining(original))),
          requestId: input.requestId,
          stockReturnNote: input.stockReturnNote ?? null,
          nowMs: deps.now(),
        });
        (await deps.createIfAbsent(adjustmentDocId(orderId, original.lineKey, input.requestId), adj as unknown as Doc)) ? (created += 1) : (existing += 1);
      } catch (err) {
        unresolved += 1;
        logSafe("adjustment", err);
      }
    }
    if (!created && !existing && !unresolved) return { skipped: true, reason: "NOTHING_TO_REFUND" };
    return { skipped: false, created, existing, unresolved, unallocatedPaise: unallocated };
  } catch (err) {
    logSafe("refund", err);
    return { skipped: true, reason: "ERROR" };
  }
}

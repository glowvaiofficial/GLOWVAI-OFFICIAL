// Per-order-line money record (Stage 4). PURE: no I/O. Built from integer paise only.
//
// Rules (owner decisions, see PLAN-CATALOGUE-PRICING-2026-12-21.md section 3):
//   vendorPayout         = MRP x vendorPayoutPercent x qty        (never from the discounted price)
//   productSelling       = what the customer actually paid for the line (after every discount)
//   glowvaiGrossMargin   = productSelling - vendorPayout          (a gross margin, NOT profit)
// Delivery, gateway, packaging and tax are separate fields and are never deducted from the vendor payout.
// Records are append-only: a refund is a NEW adjustment record with negative amounts that points at the original.
import { computePricing, MAX_MRP_PAISE, type CatalogPricingSettings } from "./catalogPricing";

export const SETTLEMENT_COLLECTION = "orderLineSettlements";

export type SettlementStatus = "PENDING_SETTLEMENT" | "ELIGIBLE" | "SETTLED" | "REFUND_ADJUSTMENT" | "DISPUTED";
export const SETTLEMENT_STATUSES: readonly SettlementStatus[] = ["PENDING_SETTLEMENT", "ELIGIBLE", "SETTLED", "REFUND_ADJUSTMENT", "DISPUTED"];

/** Allowed moves of a line's settlement status. Anything not listed is refused. REFUND_ADJUSTMENT is final. */
export const SETTLEMENT_TRANSITIONS: Readonly<Record<SettlementStatus, readonly SettlementStatus[]>> = {
  PENDING_SETTLEMENT: ["ELIGIBLE", "DISPUTED", "REFUND_ADJUSTMENT"],
  ELIGIBLE: ["SETTLED", "DISPUTED", "REFUND_ADJUSTMENT"],
  SETTLED: ["DISPUTED", "REFUND_ADJUSTMENT"],
  DISPUTED: ["PENDING_SETTLEMENT", "ELIGIBLE", "REFUND_ADJUSTMENT"],
  REFUND_ADJUSTMENT: [],
};

export function canTransition(from: SettlementStatus, to: SettlementStatus): boolean {
  return SETTLEMENT_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface TaxFields {
  taxableValuePaise: number | null;
  gstPaise: number | null;
  note: "rules pending accountant";
}

export interface LineCosts {
  deliveryChargePaise?: number;
  gatewayFeePaise?: number;
  packagingPaise?: number;
}

export interface LineRecord {
  kind: "LINE";
  id: string;
  orderId: string;
  lineKey: string;
  /** The global catalogue product id. */
  productId: string;
  variantId: string | null;
  vendorId: string;
  qty: number;
  /** MRP x qty. */
  originalMrpPaise: number;
  /** MRP x qty - productSellingPaise. */
  customerDiscountPaise: number;
  /** What the customer paid for this line. */
  productSellingPaise: number;
  vendorPayoutPercent: number;
  /** MRP x payout% x qty. Never reduced by customer discounts or fees. */
  vendorPayoutPaise: number;
  /** productSelling - vendorPayout. A gross margin, not profit. */
  glowvaiGrossMarginPaise: number;
  /** Separate cost fields; null = not recorded for this line. */
  deliveryChargePaise: number | null;
  gatewayFeePaise: number | null;
  packagingPaise: number | null;
  taxFields: TaxFields;
  refundAdjustmentPaise: 0;
  settlementStatus: SettlementStatus;
  /** Free text note about stock coming back after a refund/return. Informational only; stock logic is unchanged. */
  stockReturnNote: string | null;
  createdAtMs: number;
}

export interface RefundAdjustmentRecord {
  kind: "REFUND_ADJUSTMENT";
  id: string;
  orderId: string;
  lineKey: string;
  /** Id of the original line record this adjusts. The original is never edited. */
  adjustsId: string;
  requestId: string;
  productId: string;
  variantId: string | null;
  vendorId: string;
  /** All amounts below are zero or negative. */
  qty: number;
  productSellingPaise: number;
  /** Proportional share of the original vendor payout. Whether the vendor bears it is decided at settlement. */
  vendorPayoutPaise: number;
  glowvaiGrossMarginPaise: number;
  /** Mirrors productSellingPaise: the money handed back to the customer for this line. */
  refundAdjustmentPaise: number;
  settlementStatus: "REFUND_ADJUSTMENT";
  payoutReversalPolicy: "PENDING_OWNER_DECISION";
  stockReturnNote: string | null;
  createdAtMs: number;
}

const isNonNegInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const cleanId = (s: string): string => s.replace(/[\/\s]/g, "_");

/** Stable key of a line within an order. */
export function lineKeyFor(productId: string, variantId?: string | null): string {
  return variantId ? `${cleanId(productId)}~${cleanId(variantId)}` : cleanId(productId);
}
export const lineDocId = (orderId: string, lineKey: string): string => `${orderId}__${lineKey}`;
export const adjustmentDocId = (orderId: string, lineKey: string, n: string): string => `${orderId}__${lineKey}__adj__${cleanId(n)}`;

export interface BuildLineInput {
  orderId: string;
  lineKey: string;
  productId: string;
  variantId?: string | null;
  vendorId: string;
  qty: number;
  mrpPaise: number;
  /** What the customer actually paid per unit after all discounts. */
  sellingUnitPaise: number;
  /** Exact line total when an order-level discount was shared out and does not divide by qty. Wins over unit x qty. */
  sellingTotalPaise?: number;
  settings: CatalogPricingSettings;
  costs?: LineCosts;
  stockReturnNote?: string | null;
  nowMs?: number;
}

/** Throws RangeError on invalid input (callers in the order flow catch it). */
export function buildLineRecord(input: BuildLineInput): LineRecord {
  const { orderId, lineKey, productId, vendorId, qty, mrpPaise, sellingUnitPaise, settings } = input;
  if (!orderId || !lineKey || !productId || !vendorId) throw new RangeError("orderId, lineKey, productId and vendorId are required");
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000) throw new RangeError("qty must be a whole number from 1 to 1000");
  if (!isNonNegInt(mrpPaise) || mrpPaise > MAX_MRP_PAISE) throw new RangeError("mrpPaise must be whole paise");
  if (!isNonNegInt(sellingUnitPaise)) throw new RangeError("sellingUnitPaise must be whole paise");
  if (input.sellingTotalPaise !== undefined && !isNonNegInt(input.sellingTotalPaise)) throw new RangeError("sellingTotalPaise must be whole paise");
  for (const v of [input.costs?.deliveryChargePaise, input.costs?.gatewayFeePaise, input.costs?.packagingPaise]) {
    if (v !== undefined && !isNonNegInt(v)) throw new RangeError("costs must be whole paise");
  }
  // Payout comes from MRP only: pricing with a 0% discount gives the per-unit payout under the same rounding rule.
  const unit = computePricing({ mrpPaise, discountPercent: 0, settings });
  const originalMrpPaise = mrpPaise * qty;
  const productSellingPaise = input.sellingTotalPaise ?? sellingUnitPaise * qty;
  const vendorPayoutPaise = unit.vendorPayoutPaise * qty;
  const c = input.costs;
  return {
    kind: "LINE",
    id: lineDocId(orderId, lineKey),
    orderId,
    lineKey,
    productId,
    variantId: input.variantId ?? null,
    vendorId,
    qty,
    originalMrpPaise,
    customerDiscountPaise: originalMrpPaise - productSellingPaise,
    productSellingPaise,
    vendorPayoutPercent: settings.vendorPayoutPercent,
    vendorPayoutPaise,
    glowvaiGrossMarginPaise: productSellingPaise - vendorPayoutPaise,
    deliveryChargePaise: c?.deliveryChargePaise ?? null,
    gatewayFeePaise: c?.gatewayFeePaise ?? null,
    packagingPaise: c?.packagingPaise ?? null,
    taxFields: { taxableValuePaise: null, gstPaise: null, note: "rules pending accountant" },
    refundAdjustmentPaise: 0,
    settlementStatus: "PENDING_SETTLEMENT",
    stockReturnNote: input.stockReturnNote ?? null,
    createdAtMs: input.nowMs ?? Date.now(),
  };
}

/** Gross margin less the separate costs. Shown beside the margin; costs are never taken from the vendor payout. */
export function contributionPaise(r: Pick<LineRecord, "glowvaiGrossMarginPaise" | "deliveryChargePaise" | "gatewayFeePaise" | "packagingPaise">): number {
  return r.glowvaiGrossMarginPaise - (r.deliveryChargePaise ?? 0) - (r.gatewayFeePaise ?? 0) - (r.packagingPaise ?? 0);
}

export interface RefundInput {
  refundedQty: number;
  refundedPaise: number;
  requestId: string;
  stockReturnNote?: string | null;
  nowMs?: number;
}

/** A NEW record with negative amounts that references the original. The original object is not touched. */
export function buildRefundAdjustment(original: Readonly<LineRecord>, r: RefundInput): RefundAdjustmentRecord {
  if (!r.requestId) throw new RangeError("requestId is required");
  if (!isNonNegInt(r.refundedQty) || r.refundedQty > original.qty) throw new RangeError("refundedQty must be a whole number from 0 to the line qty");
  if (!isNonNegInt(r.refundedPaise) || r.refundedPaise > original.productSellingPaise) throw new RangeError("refundedPaise must be whole paise, at most the line selling total");
  if (r.refundedQty === 0 && r.refundedPaise === 0) throw new RangeError("nothing to refund");
  // Payout share: by quantity when units come back, otherwise by the share of money refunded. Round half up, integers only.
  const num = r.refundedQty > 0 ? r.refundedQty : r.refundedPaise;
  const den = r.refundedQty > 0 ? original.qty : original.productSellingPaise;
  const payoutShare = den === 0 ? 0 : Math.floor((original.vendorPayoutPaise * num * 2 + den) / (2 * den));
  const selling = -r.refundedPaise;
  const payout = -Math.min(payoutShare, original.vendorPayoutPaise);
  return {
    kind: "REFUND_ADJUSTMENT",
    id: adjustmentDocId(original.orderId, original.lineKey, r.requestId),
    orderId: original.orderId,
    lineKey: original.lineKey,
    adjustsId: original.id,
    requestId: r.requestId,
    productId: original.productId,
    variantId: original.variantId,
    vendorId: original.vendorId,
    qty: -r.refundedQty,
    productSellingPaise: selling,
    vendorPayoutPaise: payout,
    glowvaiGrossMarginPaise: selling - payout,
    refundAdjustmentPaise: selling,
    settlementStatus: "REFUND_ADJUSTMENT",
    payoutReversalPolicy: "PENDING_OWNER_DECISION",
    stockReturnNote: r.stockReturnNote ?? null,
    createdAtMs: r.nowMs ?? Date.now(),
  };
}

/** Shares `total` over `weights` with the largest-remainder rule so the parts add up exactly. Integers only. */
export function allocateProRata(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!isNonNegInt(total) || sum <= 0) return weights.map(() => 0);
  const base = weights.map((w) => Math.floor((total * w) / sum));
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = weights
    .map((w, i) => ({ i, rem: (total * w) % sum }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  for (const o of order) {
    if (left <= 0) break;
    if (weights[o.i] > 0) {
      base[o.i] += 1;
      left -= 1;
    }
  }
  return base;
}

// Central catalogue pricing engine (Stage 1). PURE: no I/O, no Firestore, not wired into any route.
//
// Owner-specified formulas (do not change):
//   vendorPayout        = MRP x vendorPayoutPercent            (never based on the discounted price)
//   selling price       = MRP - MRP x discount / 100
//   gross margin        = selling price - vendor payout        (a margin, never called "profit")
//
// Money is ALWAYS integer paise. Percents are accepted with at most 2 decimals and converted to integer basis points
// (1% = 100 bp) so no float multiplication ever touches money.
// Rounding rule: ROUND HALF UP on paise, done in integers: floor((paise x bp + 5000) / 10000).
//   - payout   = roundHalfUp(MRP x payoutBp / 10000)
//   - discount = roundHalfUp(MRP x discountBp / 10000); selling = MRP - discount  (so selling + discount == MRP exactly)
//   - margin   = selling - payout (exact integer subtraction, may be negative only when the guard is bypassed)
// Fees (delivery, gateway, packaging, tax) are separate; they are never deducted from the vendor payout.

export type Paise = number;

export interface CatalogPricingSettings {
  /** Share of MRP paid to the vendor. Default 75. */
  vendorPayoutPercent: number;
  /** Customer discount used when no rule applies. Default 5. */
  defaultCustomerDiscountPercent: number;
  /** Hard ceiling: a discount above this is blocked. Default 20. */
  maxDiscountPercent: number;
  /** Gross margin after discount must stay >= this many paise. Default 0. */
  minMarginPaise: Paise;
  /** Gross margin after discount must stay >= this percent of MRP. Default 0. */
  minMarginPercentOfMrp: number;
  /** A discount above this needs admin approval. Default 10. */
  requireApprovalAboveDiscountPercent: number;
}

export const DEFAULT_CATALOG_PRICING_SETTINGS: Readonly<CatalogPricingSettings> = Object.freeze({
  vendorPayoutPercent: 75,
  defaultCustomerDiscountPercent: 5,
  maxDiscountPercent: 20,
  minMarginPaise: 0,
  minMarginPercentOfMrp: 0,
  requireApprovalAboveDiscountPercent: 10,
});

/** Largest MRP accepted (Rs 1 crore) so paise x basis points stays far inside Number.MAX_SAFE_INTEGER. */
export const MAX_MRP_PAISE = 1_000_000_000;

const BP = 10_000;

/** Percent (max 2 decimals, 0-100) to integer basis points, or null when invalid. */
function toBp(percent: unknown): number | null {
  if (typeof percent !== "number" || !Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const bp = Math.round(percent * 100);
  if (Math.abs(bp - percent * 100) > 1e-6) return null; // more than 2 decimals
  return bp;
}

/** Integer paise x basis points / 10000, rounded half up. Inputs must be non-negative safe integers. */
function mulBpHalfUp(paise: Paise, bp: number): Paise {
  return Math.floor((paise * bp + BP / 2) / BP);
}

const isPaise = (v: unknown): v is Paise => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

// ---------- settings ----------

const PERCENT_KEYS = [
  "vendorPayoutPercent",
  "defaultCustomerDiscountPercent",
  "maxDiscountPercent",
  "minMarginPercentOfMrp",
  "requireApprovalAboveDiscountPercent",
] as const;

/** Strict validation. Returns a list of problems (empty = valid). Never throws. */
export function validateSettings(s: unknown): string[] {
  const errors: string[] = [];
  if (!s || typeof s !== "object") return ["settings must be an object"];
  const o = s as Record<string, unknown>;
  for (const k of PERCENT_KEYS) {
    if (toBp(o[k]) === null) errors.push(`${k} must be a number from 0 to 100 with at most 2 decimals`);
  }
  if (!isPaise(o.minMarginPaise)) errors.push("minMarginPaise must be a non-negative whole number of paise");
  if (errors.length) return errors;
  const t = o as unknown as CatalogPricingSettings;
  if (t.vendorPayoutPercent + t.maxDiscountPercent > 100) errors.push("vendorPayoutPercent plus maxDiscountPercent cannot exceed 100 (margin would go negative)");
  if (t.defaultCustomerDiscountPercent > t.maxDiscountPercent) errors.push("defaultCustomerDiscountPercent cannot exceed maxDiscountPercent");
  if (t.requireApprovalAboveDiscountPercent > t.maxDiscountPercent) errors.push("requireApprovalAboveDiscountPercent cannot exceed maxDiscountPercent");
  if (t.minMarginPercentOfMrp > 100 - t.vendorPayoutPercent) errors.push("minMarginPercentOfMrp cannot exceed the gross share (100 - vendorPayoutPercent)");
  return errors;
}

const clampPct = (v: unknown, fallback: number): number => {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.round(Math.min(100, Math.max(0, v)) * 100) / 100;
};

/**
 * Turn a raw Firestore doc (admin_config/catalogPricing, optionally wrapped as {value: {...}}) into valid settings.
 * Missing / NaN / wrong-type fields take defaults, percents are clamped to 0-100 and rounded to 2 decimals, then the
 * cross-field constraints are enforced by clamping (never throws, always returns settings that pass validateSettings).
 */
export function normalizeSettings(raw: unknown): CatalogPricingSettings {
  const d = DEFAULT_CATALOG_PRICING_SETTINGS;
  const box = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const o = box.value && typeof box.value === "object" ? (box.value as Record<string, unknown>) : box;
  const payout = clampPct(o.vendorPayoutPercent, d.vendorPayoutPercent);
  const maxDiscount = Math.min(clampPct(o.maxDiscountPercent, d.maxDiscountPercent), 100 - payout);
  const minPaise = typeof o.minMarginPaise === "number" && Number.isSafeInteger(o.minMarginPaise) && o.minMarginPaise >= 0 ? o.minMarginPaise : d.minMarginPaise;
  return {
    vendorPayoutPercent: payout,
    maxDiscountPercent: maxDiscount,
    defaultCustomerDiscountPercent: Math.min(clampPct(o.defaultCustomerDiscountPercent, d.defaultCustomerDiscountPercent), maxDiscount),
    requireApprovalAboveDiscountPercent: Math.min(clampPct(o.requireApprovalAboveDiscountPercent, d.requireApprovalAboveDiscountPercent), maxDiscount),
    minMarginPaise: minPaise,
    minMarginPercentOfMrp: Math.min(clampPct(o.minMarginPercentOfMrp, d.minMarginPercentOfMrp), 100 - payout),
  };
}

/** Firestore location of the settings (read/write helpers live with the admin routes in a later stage). */
export const CATALOG_PRICING_DOC_PATH = "admin_config/catalogPricing";
export const CATALOG_PRICING_SCHEMA_VERSION = 1;

export interface CatalogPricingDoc extends CatalogPricingSettings {
  schemaVersion: number;
  updatedAtMs?: number;
  updatedBy?: string;
}

/** Validated settings as the plain object to store. Throws on invalid settings so a bad write can never be built. */
export function toSettingsDoc(settings: CatalogPricingSettings, meta: { updatedAtMs?: number; updatedBy?: string } = {}): CatalogPricingDoc {
  const errors = validateSettings(settings);
  if (errors.length) throw new Error(`Invalid pricing settings: ${errors.join("; ")}`);
  return { ...settings, schemaVersion: CATALOG_PRICING_SCHEMA_VERSION, ...meta };
}

// ---------- pricing ----------

export interface PricingResult {
  mrpPaise: Paise;
  discountPaise: Paise;
  sellingPaise: Paise;
  vendorPayoutPaise: Paise;
  glowvaiGrossMarginPaise: number;
  discountPercentApplied: number;
}

export type PricingError = { ok: false; error: string };

/** Pricing for one unit. Throws RangeError on invalid input; use tryComputePricing for a result object. */
export function computePricing(input: { mrpPaise: number; discountPercent: number; settings: CatalogPricingSettings }): PricingResult {
  const { mrpPaise, discountPercent, settings } = input;
  if (!isPaise(mrpPaise) || mrpPaise > MAX_MRP_PAISE) throw new RangeError("mrpPaise must be a whole number of paise from 0 to " + MAX_MRP_PAISE);
  const dBp = toBp(discountPercent);
  if (dBp === null) throw new RangeError("discountPercent must be a number from 0 to 100 with at most 2 decimals");
  const problems = validateSettings(settings);
  if (problems.length) throw new RangeError("Invalid pricing settings: " + problems.join("; "));
  const pBp = toBp(settings.vendorPayoutPercent) as number;
  const vendorPayoutPaise = mulBpHalfUp(mrpPaise, pBp); // from MRP only, never from the discounted price
  const discountPaise = mulBpHalfUp(mrpPaise, dBp);
  const sellingPaise = mrpPaise - discountPaise;
  return {
    mrpPaise,
    discountPaise,
    sellingPaise,
    vendorPayoutPaise,
    glowvaiGrossMarginPaise: sellingPaise - vendorPayoutPaise,
    discountPercentApplied: dBp / 100,
  };
}

export function tryComputePricing(input: Parameters<typeof computePricing>[0]): ({ ok: true } & PricingResult) | PricingError {
  try {
    return { ok: true, ...computePricing(input) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "invalid input" };
  }
}

// ---------- discount guard ----------

export interface ExpectedCosts {
  deliveryPaise?: Paise;
  gatewayPaise?: Paise;
  packagingPaise?: Paise;
}

export type DiscountReasonCode =
  | "INVALID_INPUT"
  | "ABOVE_MAX_DISCOUNT"
  | "MARGIN_BELOW_MINIMUM"
  | "NEEDS_ADMIN_APPROVAL"
  | "NEGATIVE_CONTRIBUTION";

export interface DiscountReason {
  code: DiscountReasonCode;
  /** "block" stops the discount, "approval" needs an admin, "warn" is information only. */
  severity: "block" | "approval" | "warn";
  message: string;
}

export interface DiscountCheck {
  /** True when the discount may be used (not blocked). It can still need admin approval. */
  ok: boolean;
  needsAdminApproval: boolean;
  blocked: boolean;
  reasons: DiscountReason[];
  /** Gross margin after discount (selling - payout); null when the input was invalid. */
  grossMarginPaise: number | null;
  /** Margin minus the optional expected costs, shown separately; costs are never taken from the vendor payout. */
  contributionPaise: number | null;
}

export function checkDiscount(input: { mrpPaise: number; discountPercent: number; settings: CatalogPricingSettings; cost?: ExpectedCosts }): DiscountCheck {
  const { settings, cost } = input;
  const priced = tryComputePricing({ mrpPaise: input.mrpPaise, discountPercent: input.discountPercent, settings });
  if (!priced.ok) {
    return { ok: false, needsAdminApproval: false, blocked: true, grossMarginPaise: null, contributionPaise: null, reasons: [{ code: "INVALID_INPUT", severity: "block", message: priced.error }] };
  }
  const reasons: DiscountReason[] = [];
  const pct = priced.discountPercentApplied;
  let blocked = false;
  if (pct > settings.maxDiscountPercent) {
    blocked = true;
    reasons.push({ code: "ABOVE_MAX_DISCOUNT", severity: "block", message: `Discount ${pct}% is above the maximum of ${settings.maxDiscountPercent}%.` });
  }
  const minByPercent = mulBpHalfUp(priced.mrpPaise, toBp(settings.minMarginPercentOfMrp) as number);
  const minMargin = Math.max(0, settings.minMarginPaise, minByPercent);
  if (priced.glowvaiGrossMarginPaise < minMargin) {
    blocked = true;
    reasons.push({ code: "MARGIN_BELOW_MINIMUM", severity: "block", message: `Gross margin ${priced.glowvaiGrossMarginPaise} paise is below the minimum of ${minMargin} paise.` });
  }
  const needsAdminApproval = pct > settings.requireApprovalAboveDiscountPercent;
  if (needsAdminApproval) {
    reasons.push({ code: "NEEDS_ADMIN_APPROVAL", severity: "approval", message: `Discount ${pct}% is above ${settings.requireApprovalAboveDiscountPercent}% and needs admin approval.` });
  }
  let contributionPaise: number | null = null;
  if (cost) {
    const parts = [cost.deliveryPaise, cost.gatewayPaise, cost.packagingPaise].map((v) => (v === undefined ? 0 : v));
    if (parts.every(isPaise)) {
      contributionPaise = priced.glowvaiGrossMarginPaise - parts.reduce((a, b) => a + b, 0);
      if (contributionPaise < 0) {
        reasons.push({ code: "NEGATIVE_CONTRIBUTION", severity: "warn", message: `After expected delivery, gateway and packaging costs the contribution is ${contributionPaise} paise.` });
      }
    } else {
      blocked = true;
      reasons.push({ code: "INVALID_INPUT", severity: "block", message: "cost values must be whole non-negative paise" });
    }
  }
  return { ok: !blocked, needsAdminApproval, blocked, reasons, grossMarginPaise: priced.glowvaiGrossMarginPaise, contributionPaise };
}

// ---------- which discount wins ----------

export interface CampaignRule {
  id?: string;
  percent: number;
  startsAtMs: number;
  endsAtMs: number;
  /** Set false to switch a campaign off without deleting it. Default true. */
  active?: boolean;
  /** Higher wins when several campaigns overlap. Default 0. */
  priority?: number;
}

export interface DiscountRules {
  nowMs: number;
  campaigns?: CampaignRule[];
  productPercent?: number | null;
  categoryPercent?: number | null;
  /** Normally settings.defaultCustomerDiscountPercent. */
  defaultPercent: number;
}

export type DiscountSource = "campaign" | "product" | "category" | "default";

export interface ResolvedDiscount {
  percent: number;
  source: DiscountSource;
  /** Campaign id when a campaign won. */
  ruleId?: string;
}

/**
 * Pick exactly ONE discount. Priority: active campaign inside its date window > product > category > default.
 * Rules never stack or add up. A rule with an invalid percent is ignored and the next level is used.
 * Several overlapping campaigns: highest priority, then the LATER start, then id order,
 * so the result never depends on array order.
 */
export function resolveDiscount(rules: DiscountRules): ResolvedDiscount {
  const now = rules.nowMs;
  const live = (rules.campaigns ?? [])
    .filter((c) => c && c.active !== false && toBp(c.percent) !== null && Number.isFinite(c.startsAtMs) && Number.isFinite(c.endsAtMs) && now >= c.startsAtMs && now < c.endsAtMs)
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || b.startsAtMs - a.startsAtMs || (a.id ?? "").localeCompare(b.id ?? ""));
  if (live.length) {
    const w = live[0];
    return { percent: w.percent, source: "campaign", ...(w.id !== undefined ? { ruleId: w.id } : {}) };
  }
  if (toBp(rules.productPercent) !== null) return { percent: rules.productPercent as number, source: "product" };
  if (toBp(rules.categoryPercent) !== null) return { percent: rules.categoryPercent as number, source: "category" };
  return { percent: toBp(rules.defaultPercent) !== null ? rules.defaultPercent : DEFAULT_CATALOG_PRICING_SETTINGS.defaultCustomerDiscountPercent, source: "default" };
}

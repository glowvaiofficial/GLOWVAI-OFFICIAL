import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CATALOG_PRICING_SETTINGS as D,
  CATALOG_PRICING_DOC_PATH,
  checkDiscount,
  computePricing,
  normalizeSettings,
  resolveDiscount,
  toSettingsDoc,
  tryComputePricing,
  validateSettings,
  type CatalogPricingSettings,
} from "../../lib/pricing/catalogPricing";

const S: CatalogPricingSettings = { ...D };
const RS1000 = 100_000;

describe("owner's cases (MRP Rs 1000)", () => {
  for (const [pct, sell, payout, margin] of [[5, 95_000, 75_000, 20_000], [10, 90_000, 75_000, 15_000], [15, 85_000, 75_000, 10_000]] as const) {
    test(`${pct}% => selling ${sell / 100}, vendor ${payout / 100}, margin ${margin / 100}`, () => {
      const r = computePricing({ mrpPaise: RS1000, discountPercent: pct, settings: S });
      assert.equal(r.sellingPaise, sell);
      assert.equal(r.vendorPayoutPaise, payout);
      assert.equal(r.glowvaiGrossMarginPaise, margin);
      assert.equal(r.discountPaise, RS1000 - sell);
      assert.equal(r.discountPercentApplied, pct);
    });
  }
  test("0% discount", () => {
    const r = computePricing({ mrpPaise: RS1000, discountPercent: 0, settings: S });
    assert.deepEqual([r.discountPaise, r.sellingPaise, r.vendorPayoutPaise, r.glowvaiGrossMarginPaise], [0, 100_000, 75_000, 25_000]);
  });
});

describe("rounding is half up on paise", () => {
  test("MRP 99.99 at 7%", () => {
    // discount 9999*7% = 699.93 -> 700 ; payout 9999*75% = 7499.25 -> 7499
    const r = computePricing({ mrpPaise: 9999, discountPercent: 7, settings: S });
    assert.deepEqual(r, { mrpPaise: 9999, discountPaise: 700, sellingPaise: 9299, vendorPayoutPaise: 7499, glowvaiGrossMarginPaise: 1800, discountPercentApplied: 7 });
  });
  test("exact .5 rounds up", () => {
    // 10 paise x 75% = 7.5 -> 8 ; 10 x 5% = 0.5 -> 1
    const r = computePricing({ mrpPaise: 10, discountPercent: 5, settings: S });
    assert.equal(r.vendorPayoutPaise, 8);
    assert.equal(r.discountPaise, 1);
    assert.equal(r.sellingPaise, 9);
  });
  test("selling + discount always equals MRP; all outputs are integers", () => {
    for (let mrp = 0; mrp <= 3000; mrp += 7) {
      for (const pct of [0, 0.5, 3.33, 5, 7.25, 10, 12.5, 20]) {
        const r = computePricing({ mrpPaise: mrp, discountPercent: pct, settings: S });
        assert.equal(r.sellingPaise + r.discountPaise, mrp);
        for (const k of ["mrpPaise", "discountPaise", "sellingPaise", "vendorPayoutPaise", "glowvaiGrossMarginPaise"] as const) assert.ok(Number.isInteger(r[k]), `${k} integer for ${mrp}@${pct}`);
      }
    }
  });
  test("fractional discount percent with 2 decimals is exact", () => {
    assert.equal(computePricing({ mrpPaise: 100_000, discountPercent: 7.5, settings: S }).discountPaise, 7_500);
  });
});

describe("payout never depends on the discount", () => {
  test("same payout for every discount", () => {
    const payouts = new Set([0, 1, 5, 7.5, 10, 15, 20, 100].map((p) => computePricing({ mrpPaise: 123_457, discountPercent: p, settings: S }).vendorPayoutPaise));
    assert.equal(payouts.size, 1);
  });
  test("payout follows the setting, not the selling price", () => {
    const r = computePricing({ mrpPaise: RS1000, discountPercent: 10, settings: { ...S, vendorPayoutPercent: 70 } });
    assert.equal(r.vendorPayoutPaise, 70_000);
  });
});

describe("invalid input never leaks floats or NaN", () => {
  test("bad MRP and discount are refused", () => {
    for (const mrp of [-1, 1.5, NaN, Infinity, 2_000_000_000]) assert.equal(tryComputePricing({ mrpPaise: mrp, discountPercent: 5, settings: S }).ok, false);
    for (const d of [-1, 100.01, NaN, 5.123, "5" as unknown as number]) assert.equal(tryComputePricing({ mrpPaise: 1000, discountPercent: d, settings: S }).ok, false);
    assert.throws(() => computePricing({ mrpPaise: 1000, discountPercent: NaN, settings: S }), RangeError);
  });
});

describe("checkDiscount", () => {
  const check = (discountPercent: number, extra: Partial<Parameters<typeof checkDiscount>[0]> = {}) => checkDiscount({ mrpPaise: RS1000, discountPercent, settings: S, ...extra });
  test("5% and 10% are fine without approval", () => {
    for (const p of [5, 10]) {
      const c = check(p);
      assert.deepEqual([c.ok, c.blocked, c.needsAdminApproval, c.reasons.length], [true, false, false, 0]);
    }
  });
  test("15% needs approval but is allowed", () => {
    const c = check(15);
    assert.deepEqual([c.ok, c.blocked, c.needsAdminApproval], [true, false, true]);
    assert.equal(c.reasons[0].code, "NEEDS_ADMIN_APPROVAL");
  });
  test("above max (20%) is blocked", () => {
    const c = check(25);
    assert.equal(c.blocked, true);
    assert.equal(c.ok, false);
    assert.ok(c.reasons.some((r) => r.code === "ABOVE_MAX_DISCOUNT"));
  });
  test("100% is blocked, margin negative", () => {
    const c = check(100);
    assert.equal(c.blocked, true);
    assert.ok(c.reasons.some((r) => r.code === "MARGIN_BELOW_MINIMUM"));
    assert.equal(c.grossMarginPaise, -75_000);
  });
  test("margin minimum in paise and as percent of MRP blocks", () => {
    assert.equal(check(15, { settings: { ...S, minMarginPaise: 10_001 } }).blocked, true);
    assert.equal(check(15, { settings: { ...S, minMarginPaise: 10_000 } }).blocked, false);
    assert.equal(check(15, { settings: { ...S, minMarginPercentOfMrp: 11 } }).blocked, true);
    assert.equal(check(15, { settings: { ...S, minMarginPercentOfMrp: 10 } }).blocked, false);
  });
  test("negative contribution warns but does not block, and never touches payout", () => {
    const c = check(15, { cost: { deliveryPaise: 6000, gatewayPaise: 2500, packagingPaise: 2000 } });
    assert.equal(c.ok, true);
    assert.equal(c.grossMarginPaise, 10_000);
    assert.equal(c.contributionPaise, -500);
    assert.ok(c.reasons.some((r) => r.code === "NEGATIVE_CONTRIBUTION" && r.severity === "warn"));
    assert.equal(computePricing({ mrpPaise: RS1000, discountPercent: 15, settings: S }).vendorPayoutPaise, 75_000);
  });
  test("positive contribution has no warning; bad costs and bad input are blocked", () => {
    const c = check(5, { cost: { deliveryPaise: 5000 } });
    assert.equal(c.contributionPaise, 15_000);
    assert.equal(c.reasons.length, 0);
    assert.equal(check(5, { cost: { deliveryPaise: -1 } }).blocked, true);
    assert.equal(check(NaN).blocked, true);
    assert.equal(checkDiscount({ mrpPaise: -5, discountPercent: 5, settings: S }).reasons[0].code, "INVALID_INPUT");
  });
});

describe("settings", () => {
  test("defaults are valid", () => {
    assert.deepEqual(validateSettings(D), []);
    assert.deepEqual([D.vendorPayoutPercent, D.defaultCustomerDiscountPercent, D.maxDiscountPercent, D.requireApprovalAboveDiscountPercent, D.minMarginPaise], [75, 5, 20, 10, 0]);
  });
  test("rejects NaN, negative, over 100, too many decimals, bad paise", () => {
    for (const bad of [NaN, -1, 101, Infinity, 1.234, "75"]) assert.ok(validateSettings({ ...S, vendorPayoutPercent: bad }).length > 0, String(bad));
    assert.ok(validateSettings({ ...S, minMarginPaise: -1 }).length > 0);
    assert.ok(validateSettings({ ...S, minMarginPaise: 1.5 }).length > 0);
    assert.ok(validateSettings(null).length > 0);
  });
  test("cross-field constraints", () => {
    assert.ok(validateSettings({ ...S, vendorPayoutPercent: 90, maxDiscountPercent: 20 }).length > 0);
    assert.ok(validateSettings({ ...S, defaultCustomerDiscountPercent: 25 }).length > 0);
    assert.ok(validateSettings({ ...S, requireApprovalAboveDiscountPercent: 30 }).length > 0);
    assert.ok(validateSettings({ ...S, minMarginPercentOfMrp: 30 }).length > 0);
  });
  test("computePricing refuses invalid settings", () => {
    assert.throws(() => computePricing({ mrpPaise: 1000, discountPercent: 5, settings: { ...S, vendorPayoutPercent: NaN } }), RangeError);
  });
  test("normalizeSettings fills defaults, unwraps value, clamps, and always validates", () => {
    assert.deepEqual(normalizeSettings(undefined), S);
    assert.deepEqual(normalizeSettings({}), S);
    assert.deepEqual(normalizeSettings({ value: { vendorPayoutPercent: 70 } }), { ...S, vendorPayoutPercent: 70 });
    const odd = normalizeSettings({ vendorPayoutPercent: 150, maxDiscountPercent: -4, defaultCustomerDiscountPercent: NaN, minMarginPaise: -9, requireApprovalAboveDiscountPercent: "x" });
    assert.deepEqual(validateSettings(odd), []);
    assert.equal(odd.vendorPayoutPercent, 100);
    assert.equal(odd.maxDiscountPercent, 0);
    for (const raw of [{ vendorPayoutPercent: 95, maxDiscountPercent: 50 }, { defaultCustomerDiscountPercent: 99 }, { minMarginPercentOfMrp: 99 }, { vendorPayoutPercent: 33.339 }, null, 7, []]) {
      assert.deepEqual(validateSettings(normalizeSettings(raw)), [], JSON.stringify(raw));
    }
  });
  test("toSettingsDoc stamps a version and refuses invalid settings; doc path is fixed", () => {
    assert.equal(toSettingsDoc(S).schemaVersion, 1);
    assert.throws(() => toSettingsDoc({ ...S, maxDiscountPercent: 200 }));
    assert.equal(CATALOG_PRICING_DOC_PATH, "admin_config/catalogPricing");
  });
});

describe("resolveDiscount: one rule, never stacked", () => {
  const now = 1_000;
  const camp = { id: "c1", percent: 12, startsAtMs: 500, endsAtMs: 2_000 };
  test("active campaign beats product, category, default", () => {
    assert.deepEqual(resolveDiscount({ nowMs: now, campaigns: [camp], productPercent: 8, categoryPercent: 6, defaultPercent: 5 }), { percent: 12, source: "campaign", ruleId: "c1" });
  });
  test("campaign outside window or inactive is ignored (end is exclusive)", () => {
    for (const c of [{ ...camp, startsAtMs: 1_001 }, { ...camp, endsAtMs: 1_000 }, { ...camp, active: false }]) {
      assert.equal(resolveDiscount({ nowMs: now, campaigns: [c], productPercent: 8, defaultPercent: 5 }).source, "product");
    }
  });
  test("product > category > default", () => {
    assert.deepEqual(resolveDiscount({ nowMs: now, productPercent: 8, categoryPercent: 6, defaultPercent: 5 }), { percent: 8, source: "product" });
    assert.deepEqual(resolveDiscount({ nowMs: now, categoryPercent: 6, defaultPercent: 5 }), { percent: 6, source: "category" });
    assert.deepEqual(resolveDiscount({ nowMs: now, productPercent: null, categoryPercent: null, defaultPercent: 5 }), { percent: 5, source: "default" });
  });
  test("0% product rule is a real rule (not skipped); invalid rules fall through", () => {
    assert.deepEqual(resolveDiscount({ nowMs: now, productPercent: 0, defaultPercent: 5 }), { percent: 0, source: "product" });
    assert.equal(resolveDiscount({ nowMs: now, productPercent: NaN, categoryPercent: -3, defaultPercent: 5 }).source, "default");
  });
  test("overlapping campaigns do not stack and are order independent", () => {
    const a = { id: "a", percent: 10, startsAtMs: 0, endsAtMs: 5_000, priority: 1 };
    const b = { id: "b", percent: 15, startsAtMs: 0, endsAtMs: 5_000, priority: 2 };
    assert.deepEqual(resolveDiscount({ nowMs: now, campaigns: [a, b], defaultPercent: 5 }), { percent: 15, source: "campaign", ruleId: "b" });
    assert.deepEqual(resolveDiscount({ nowMs: now, campaigns: [b, a], defaultPercent: 5 }), { percent: 15, source: "campaign", ruleId: "b" });
    const t1 = { id: "x", percent: 9, startsAtMs: 0, endsAtMs: 5_000 };
    const t2 = { id: "y", percent: 11, startsAtMs: 0, endsAtMs: 5_000 };
    assert.equal(resolveDiscount({ nowMs: now, campaigns: [t2, t1], defaultPercent: 5 }).ruleId, "x");
    assert.equal(resolveDiscount({ nowMs: now, campaigns: [t1, t2], defaultPercent: 5 }).ruleId, "x");
  });
  test("the resolved percent is applied once", () => {
    const d = resolveDiscount({ nowMs: now, campaigns: [camp], productPercent: 8, defaultPercent: 5 });
    const r = computePricing({ mrpPaise: RS1000, discountPercent: d.percent, settings: S });
    assert.equal(r.sellingPaise, 88_000);
  });
});

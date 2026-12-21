import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CATALOG_PRICING_SETTINGS as S } from "../../lib/pricing/catalogPricing";
import { allocateProRata, buildLineRecord, buildRefundAdjustment, canTransition, contributionPaise, type SettlementStatus } from "../../lib/pricing/lineSettlement";
import { flagOn, recordDeliveredOrderLines, recordRefundAdjustment, type SettlementDeps } from "../../lib/pricing/lineSettlementStore";

const settings = { ...S };
const line = (over: Record<string, unknown> = {}) =>
  buildLineRecord({ orderId: "o1", lineKey: "p1", productId: "p1", vendorId: "v1", qty: 1, mrpPaise: 100000, sellingUnitPaise: 95000, settings, nowMs: 1, ...over } as never);

describe("buildLineRecord (owner cases)", () => {
  test("MRP 1000, 5% off: paid 950, payout 750, margin 200", () => {
    const r = line();
    assert.equal(r.productSellingPaise, 95000);
    assert.equal(r.vendorPayoutPaise, 75000);
    assert.equal(r.glowvaiGrossMarginPaise, 20000);
    assert.equal(r.customerDiscountPaise, 5000);
    assert.equal(r.settlementStatus, "PENDING_SETTLEMENT");
    assert.equal(r.refundAdjustmentPaise, 0);
    assert.deepEqual(r.taxFields, { taxableValuePaise: null, gstPaise: null, note: "rules pending accountant" });
  });
  test("15% off: 850 / 750 / 100, payout unchanged by discount", () => {
    const r = line({ sellingUnitPaise: 85000 });
    assert.deepEqual([r.productSellingPaise, r.vendorPayoutPaise, r.glowvaiGrossMarginPaise], [85000, 75000, 10000]);
  });
  test("qty 3 multiplies everything", () => {
    const r = line({ qty: 3 });
    assert.deepEqual([r.originalMrpPaise, r.productSellingPaise, r.vendorPayoutPaise, r.glowvaiGrossMarginPaise], [300000, 285000, 225000, 60000]);
  });
  test("costs are separate fields; contribution 121; payout untouched", () => {
    const r = line({ sellingUnitPaise: 95000, mrpPaise: 100000, costs: { deliveryChargePaise: 5000, gatewayFeePaise: 1900, packagingPaise: 1000 } });
    assert.equal(r.deliveryChargePaise, 5000);
    assert.equal(r.gatewayFeePaise, 1900);
    assert.equal(r.packagingPaise, 1000);
    assert.equal(r.vendorPayoutPaise, 75000);
    assert.equal(contributionPaise(r), 20000 - 7900); // 121.00
    assert.equal(contributionPaise(r), 12100);
  });
  test("costs default to null, invalid input throws", () => {
    assert.equal(line().deliveryChargePaise, null);
    assert.throws(() => line({ qty: 0 }), RangeError);
    assert.throws(() => line({ mrpPaise: 10.5 }), RangeError);
  });
});

describe("transitions", () => {
  test("table", () => {
    assert.ok(canTransition("PENDING_SETTLEMENT", "ELIGIBLE"));
    assert.ok(canTransition("ELIGIBLE", "SETTLED"));
    assert.ok(canTransition("SETTLED", "REFUND_ADJUSTMENT"));
    assert.ok(!canTransition("PENDING_SETTLEMENT", "SETTLED"));
    assert.ok(!canTransition("SETTLED", "ELIGIBLE"));
    for (const to of ["PENDING_SETTLEMENT", "ELIGIBLE", "SETTLED", "DISPUTED"] as SettlementStatus[]) assert.ok(!canTransition("REFUND_ADJUSTMENT", to));
  });
});

describe("buildRefundAdjustment (owner test 12)", () => {
  test("new negative record, original unchanged", () => {
    const orig = line({ qty: 2 });
    const snapshot = JSON.stringify(orig);
    const adj = buildRefundAdjustment(orig, { refundedQty: 1, refundedPaise: 47500, requestId: "r1", nowMs: 2 });
    assert.equal(JSON.stringify(orig), snapshot);
    assert.equal(adj.adjustsId, orig.id);
    assert.equal(adj.qty, -1);
    assert.equal(adj.productSellingPaise, -47500);
    assert.equal(adj.vendorPayoutPaise, -75000);
    assert.equal(adj.glowvaiGrossMarginPaise, 27500);
    assert.equal(adj.settlementStatus, "REFUND_ADJUSTMENT");
    assert.throws(() => buildRefundAdjustment(orig, { refundedQty: 3, refundedPaise: 1, requestId: "r" }), RangeError);
    assert.throws(() => buildRefundAdjustment(orig, { refundedQty: 0, refundedPaise: 190001, requestId: "r" }), RangeError);
  });
  test("allocateProRata adds up exactly", () => {
    const p = allocateProRata(100, [1, 1, 1]);
    assert.equal(p.reduce((a, b) => a + b, 0), 100);
  });
});

class Fake implements SettlementDeps {
  docs = new Map<string, Record<string, unknown>>();
  config: Record<string, unknown> | null = { recordLineSettlements: true };
  order: Record<string, unknown> | null = {
    status: "DELIVERED",
    vendorUid: "v1",
    pricing: { discountAmount: 0 },
    items: [{ productId: "p1", quantity: 2, unitPrice: 475, totalPrice: 950, mrp: 500 }],
  };
  writes = 0;
  readConfig = async () => this.config;
  readOrder = async () => this.order;
  readProducts = async () => new Map();
  listForOrder = async (orderId: string) => [...this.docs.values()].filter((d) => d.orderId === orderId);
  createIfAbsent = async (id: string, data: Record<string, unknown>) => {
    if (this.docs.has(id)) return false;
    this.docs.set(id, data);
    this.writes++;
    return true;
  };
  now = () => 5;
}

describe("store", () => {
  test("flag off or missing doc: nothing written", async () => {
    const f = new Fake();
    f.config = { recordLineSettlements: false };
    assert.deepEqual(await recordDeliveredOrderLines("o1", f), { skipped: true, reason: "FLAG_OFF" });
    f.config = null;
    assert.deepEqual(await recordDeliveredOrderLines("o1", f), { skipped: true, reason: "FLAG_OFF" });
    assert.deepEqual(await recordRefundAdjustment("o1", { requestId: "r", refundedPaise: 100 }, f), { skipped: true, reason: "FLAG_OFF" });
    assert.equal(f.docs.size, 0);
    assert.equal(flagOn({ value: { recordLineSettlements: true } }), true);
    assert.equal(flagOn({ recordLineSettlements: "true" }), false);
  });
  test("writes a line, second run is skipped (idempotent)", async () => {
    const f = new Fake();
    const a = await recordDeliveredOrderLines("o1", f);
    assert.deepEqual(a, { skipped: false, created: 1, existing: 0, unresolved: 0 });
    const doc = f.docs.get("o1__p1")!;
    assert.equal(doc.vendorPayoutPaise, 75000); // 500 x 75% x 2
    assert.equal(doc.productSellingPaise, 95000);
    const b = await recordDeliveredOrderLines("o1", f);
    assert.deepEqual(b, { skipped: false, created: 0, existing: 1, unresolved: 0 });
    assert.equal(f.writes, 1);
  });
  test("not delivered, unknown MRP, order discount sharing", async () => {
    const f = new Fake();
    f.order = { ...f.order!, status: "OUT_FOR_DELIVERY" };
    assert.deepEqual(await recordDeliveredOrderLines("o1", f), { skipped: true, reason: "NOT_DELIVERED" });
    f.order = { status: "DELIVERED", vendorUid: "v1", pricing: { discountAmount: 10 }, items: [{ productId: "a", quantity: 1, totalPrice: 100, mrp: 100 }, { productId: "b", quantity: 1, totalPrice: 100 }] };
    const r = await recordDeliveredOrderLines("o1", f);
    assert.deepEqual(r, { skipped: false, created: 1, existing: 0, unresolved: 1 });
    assert.equal(f.docs.get("o1__a")!.productSellingPaise, 9500); // 100 - 5 share
  });
  test("a failing dependency never throws", async () => {
    const f = new Fake();
    f.readOrder = async () => { throw new Error("boom +91 999"); };
    assert.deepEqual(await recordDeliveredOrderLines("o1", f), { skipped: true, reason: "ERROR" });
  });
  test("refund appends an adjustment, original untouched, rerun idempotent", async () => {
    const f = new Fake();
    await recordDeliveredOrderLines("o1", f);
    const before = JSON.stringify(f.docs.get("o1__p1"));
    const r = await recordRefundAdjustment("o1", { requestId: "req_1", refundedPaise: 95000 + 4000 }, f);
    assert.deepEqual(r, { skipped: false, created: 1, existing: 0, unresolved: 0, unallocatedPaise: 4000 });
    assert.equal(JSON.stringify(f.docs.get("o1__p1")), before);
    const adj = f.docs.get("o1__p1__adj__req_1")!;
    assert.equal(adj.productSellingPaise, -95000);
    assert.equal(adj.adjustsId, "o1__p1");
    const again = await recordRefundAdjustment("o1", { requestId: "req_1", refundedPaise: 99000 }, f);
    assert.ok(again.skipped || again.created === 0); // nothing left to refund or already recorded
    assert.equal(f.docs.size, 2);
  });
  test("refund before any line record is skipped", async () => {
    const f = new Fake();
    assert.deepEqual(await recordRefundAdjustment("o1", { requestId: "r", refundedPaise: 100 }, f), { skipped: true, reason: "NO_LINE_RECORDS" });
  });
});

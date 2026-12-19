import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildSettlements, cleanReference, periodLabel, SETTLEMENTS_CAP } from "../../lib/rider/settlements";

const P = "R1";
const paid = (week: string, extra: Record<string, unknown> = {}) => ({
  id: `${P}_${week}`,
  data: { partnerId: P, week, deliveries: 4, amount: 240, reference: "UPI123456", paidAt: Date.parse("2026-12-14T10:00:00Z"), paidBy: "admin@x", ...extra },
});
const earn = (week: string, amount: number, extra: Record<string, unknown> = {}) => ({ partnerId: P, week, amount, settled: false, ...extra });

describe("rider settlements", () => {
  test("no records gives an empty list, never invented", () => {
    const r = buildSettlements({ partnerId: P, settlements: [], earnings: [] });
    assert.deepEqual(r, { settlements: [], totalPaid: 0, totalPending: 0, truncated: false });
  });

  test("paid week carries utr and ISO paidAt; admin fields never leak", () => {
    const r = buildSettlements({ partnerId: P, settlements: [paid("2026-12-07")], earnings: [] });
    assert.equal(r.settlements.length, 1);
    assert.deepEqual(r.settlements[0], { id: "R1_2026-12-07", periodLabel: "7 Dec - 13 Dec 2026", deliveries: 4, amount: 240, status: "PAID", paidAt: "2026-12-14T10:00:00.000Z", utr: "UPI123456" });
    assert.equal(JSON.stringify(r).includes("admin@x"), false);
    assert.equal(r.totalPaid, 240);
  });

  test("missing paidAt and reference give null", () => {
    const r = buildSettlements({ partnerId: P, settlements: [paid("2026-12-07", { paidAt: undefined, reference: "" })], earnings: [] });
    assert.equal(r.settlements[0].paidAt, null);
    assert.equal(r.settlements[0].utr, null);
  });

  test("unsettled earnings group into one pending row per week", () => {
    const r = buildSettlements({ partnerId: P, settlements: [], earnings: [earn("2026-12-14", 60), earn("2026-12-14", 50.5), earn("2026-12-07", 40), earn("2026-12-07", 99, { settled: true })] });
    assert.deepEqual(r.settlements.map((s) => [s.id, s.deliveries, s.amount, s.status, s.paidAt, s.utr]), [
      ["pending-2026-12-14", 2, 110.5, "PENDING", null, null],
      ["pending-2026-12-07", 1, 40, "PENDING", null, null],
    ]);
    assert.equal(r.totalPending, 150.5);
    assert.equal(r.totalPaid, 0);
  });

  test("newest first, pending before paid in the same week, totals split", () => {
    const r = buildSettlements({ partnerId: P, settlements: [paid("2026-11-30"), paid("2026-12-07")], earnings: [earn("2026-12-07", 20), earn("2026-12-14", 30)] });
    assert.deepEqual(r.settlements.map((s) => s.id), ["pending-2026-12-14", "pending-2026-12-07", "R1_2026-12-07", "R1_2026-11-30"]);
    assert.equal(r.totalPaid, 480);
    assert.equal(r.totalPending, 50);
  });

  test("other riders' rows are ignored", () => {
    const r = buildSettlements({ partnerId: P, settlements: [{ id: "R2_2026-12-07", data: { partnerId: "R2", week: "2026-12-07", amount: 999 } }], earnings: [{ partnerId: "R2", week: "2026-12-07", amount: 500, settled: false }] });
    assert.equal(r.settlements.length, 0);
    assert.equal(r.totalPaid + r.totalPending, 0);
  });

  test("cap of 100 sets truncated; exactly 100 does not", () => {
    const weeks = (n: number) => Array.from({ length: n }, (_, i) => paid(new Date(Date.UTC(2024, 0, 1) + i * 7 * 86_400_000).toISOString().slice(0, 10)));
    const over = buildSettlements({ partnerId: P, settlements: weeks(101), earnings: [] });
    assert.equal(over.settlements.length, SETTLEMENTS_CAP);
    assert.equal(over.truncated, true);
    assert.equal(over.totalPaid, 101 * 240);
    assert.equal(buildSettlements({ partnerId: P, settlements: weeks(100), earnings: [] }).truncated, false);
    assert.equal(buildSettlements({ partnerId: P, settlements: [], earnings: [], readsCapped: true }).truncated, true);
  });

  test("labels and references", () => {
    assert.equal(periodLabel("2026-12-28"), "28 Dec - 3 Jan 2027");
    assert.equal(periodLabel("junk"), "Earlier week");
    assert.equal(cleanReference("  AB1  "), "AB1");
    assert.equal(cleanReference("ab"), null);
    assert.equal(cleanReference("<b>x</b>"), null);
    assert.equal(cleanReference("x".repeat(61)), null);
  });
});

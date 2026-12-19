import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { computeStatement, computeVendorLedger, orderRefunds, parseMonth, parseRange, payoutFacts, settlementOrders, settlementRows, NO_TAX_NOTE } from "../../lib/vendor/money";

const UID = "u1";
const VID = "VAPP-u1";
const IST = 330 * 60_000;
const at = (iso: string) => Date.parse(iso);
const order = (id: string, price: number, deliveredAt: number, extra: Record<string, unknown> = {}) => ({
  orderId: id, vendorUid: UID, status: "DELIVERED", deliveredAt, items: [{ productId: "p", title: "T", quantity: 1, unitPrice: price }], ...extra,
});
const settlement = (id: string, status: string, net: number, extra: Record<string, unknown> = {}) => ({
  id, vendorId: VID, period: "Dec", gross: net + 10, commission: 10, netPayout: net, status, orderIds: ["A"], createdAt: "2026-12-05T00:00:00Z", ...extra,
});
const payout = (sid: string, utr: string, when: string) => ({ type: "PAYOUT", partyId: VID, reason: `Settlement ${sid}`, reference: utr, at: when });
const win = { from: 0, to: Number.MAX_SAFE_INTEGER, cursor: 0, limit: 50 };

describe("vendor money", () => {
  test("empty history", () => {
    const l = computeVendorLedger({ uid: UID, vendorId: VID, orders: [], settlements: [], payouts: [], ...win });
    assert.deepEqual(l.entries, []);
    assert.equal(l.closingBalance, 0);
    assert.equal(settlementRows({ settlements: [], payouts: [], vendorId: VID }).length, 0);
    const s = computeStatement({ uid: UID, vendorId: VID, orders: [], settlements: [], payouts: [], ...parseMonth("2026-12", 0)!, month: "2026-12" });
    assert.equal(s.netSales, 0);
    assert.equal(s.taxNote, NO_TAX_NOTE);
  });

  test("one payout carries UTR and paid date only when released", () => {
    const rows = settlementRows({
      settlements: [settlement("SET-1", "RELEASED", 90), settlement("SET-2", "PENDING", 50)],
      payouts: [payout("SET-1", "UTR123", "2026-12-10T10:00:00Z")],
      vendorId: VID,
    });
    const paid = rows.find((r) => r.id === "SET-1")!;
    assert.equal(paid.utr, "UTR123");
    assert.equal(paid.paidAt, at("2026-12-10T10:00:00Z"));
    const open = rows.find((r) => r.id === "SET-2")!;
    assert.equal(open.utr, null);
    assert.equal(open.paidAt, null);
  });

  test("refund after sale reduces the balance; payout settles net plus stored commission", () => {
    const orders = [order("A", 100, at("2026-12-01T05:00:00Z"), { refunds: [{ requestId: "r1", status: "PROCESSED", amount: 30, at: at("2026-12-02T05:00:00Z") }, { requestId: "r2", status: "FAILED", amount: 50, at: at("2026-12-02T06:00:00Z") }] })];
    const l = computeVendorLedger({
      uid: UID, vendorId: VID, orders, settlements: [settlement("SET-1", "RELEASED", 60)], payouts: [payout("SET-1", "U1", "2026-12-10T00:00:00Z")], ...win,
    });
    assert.deepEqual(l.entries.map((e) => [e.type, e.balance]), [["SALE", 100], ["RETURN", 70], ["PAYOUT", 0]]);
    assert.equal(l.totals.returns, 30);
    assert.equal(l.totals.paidOut, 60);
    assert.equal(l.totals.commission, 10);
    assert.equal(l.entries[2].utr, "U1");
  });

  test("refund is capped at the item value (delivery part is not the store's)", () => {
    const o = order("A", 100, 1000, { refunds: [{ requestId: "r", status: "PROCESSED", amount: 140, at: 2000 }] });
    assert.deepEqual(orderRefunds(o).map((r) => r.amount), [100]);
  });

  test("window keeps the opening balance from earlier history and pages", () => {
    const orders = [order("A", 100, at("2026-11-20T00:00:00Z")), order("B", 40, at("2026-12-05T00:00:00Z")), order("C", 10, at("2026-12-06T00:00:00Z"))];
    const r = parseRange("2026-12-01", "2026-12-31", at("2026-12-19T00:00:00Z"))!;
    const l = computeVendorLedger({ uid: UID, vendorId: VID, orders, settlements: [], payouts: [], from: r.from, to: r.to, cursor: 0, limit: 1 });
    assert.equal(l.openingBalance, 100);
    assert.equal(l.closingBalance, 150);
    assert.equal(l.total, 2);
    assert.equal(l.entries.length, 1);
    assert.equal(l.nextCursor, "1");
  });

  test("month boundaries use India time", () => {
    const m = parseMonth("2026-12", 0)!;
    assert.equal(m.from, Date.UTC(2026, 11, 1) - IST);
    assert.equal(m.to, Date.UTC(2027, 0, 1) - IST - 1);
    // 18:29 UTC on 30 Nov is 23:59 IST on 30 Nov (November); 18:30 UTC is 00:00 IST on 1 Dec (December).
    const orders = [order("N", 10, at("2026-11-30T18:29:00Z")), order("D", 20, at("2026-11-30T18:30:00Z")), order("E", 5, at("2026-12-31T18:29:59Z")), order("J", 7, at("2026-12-31T18:30:00Z"))];
    const s = computeStatement({ uid: UID, vendorId: VID, orders, settlements: [], payouts: [], ...m });
    assert.equal(s.ordersDelivered, 2);
    assert.equal(s.grossSales, 25);
    assert.equal(parseMonth("2026-13", 0), null);
    assert.equal(parseMonth("abc", 0), null);
  });

  test("statement counts returns and payouts received in the month", () => {
    const orders = [order("A", 100, at("2026-12-01T05:00:00Z"), { refunds: [{ requestId: "r", status: "PROCESSED", amount: 25, at: at("2026-12-03T05:00:00Z") }] })];
    const s = computeStatement({ uid: UID, vendorId: VID, orders, settlements: [settlement("SET-1", "RELEASED", 60)], payouts: [payout("SET-1", "U", "2026-12-10T00:00:00Z")], ...parseMonth("2026-12", 0)! });
    assert.equal(s.returns, 25);
    assert.equal(s.netSales, 75);
    assert.deepEqual(s.payoutsReceived, { count: 1, netPaid: 60, commission: 10 });
  });

  test("another vendor's data is never returned", () => {
    const rows = settlementRows({ settlements: [{ ...settlement("SET-9", "RELEASED", 99), vendorId: "VAPP-other" }], payouts: [], vendorId: VID });
    assert.equal(rows.length, 0);
    const l = computeVendorLedger({ uid: UID, vendorId: VID, orders: [{ ...order("X", 500, 5000), vendorUid: "other" }], settlements: [], payouts: [], ...win });
    assert.equal(l.entries.length, 0);
    const inside = settlementOrders(["A", "X"], [order("A", 10, 1), { ...order("X", 5, 1), vendorUid: "other" }], UID);
    assert.deepEqual(inside.map((o) => o.orderId), ["A"]);
  });

  test("range validation", () => {
    assert.equal(parseRange("2026-02-30", null, 0), null);
    assert.equal(parseRange("2026-12-10", "2026-12-01", 0), null);
    assert.equal(parseRange("2025-01-01", "2026-12-31", 0), null);
    assert.ok(parseRange(null, null, at("2026-12-19T00:00:00Z")));
    assert.equal(payoutFacts([{ type: "SALE", reason: "Settlement S" }]).size, 0);
  });
});

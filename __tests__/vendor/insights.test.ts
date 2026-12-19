import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  computeOffers, computeRecommendations, computeRestock, inventoryRow, offerIsActive, salesWindow,
  DEFAULT_RESTOCK_THRESHOLD, INSIGHT_ORDER_LIMIT, MIN_ORDERS_NEEDED,
} from "../../lib/vendor/insights";

const UID = "u1";
const NOW = Date.parse("2026-12-19T10:00:00Z");
const DAY = 86_400_000;
let n = 0;
const order = (items: [string, number][], over: Record<string, unknown> = {}) => ({
  orderId: `O${++n}`, vendorUid: UID, status: "DELIVERED", deliveredAt: NOW - DAY,
  items: items.map(([productId, quantity]) => ({ productId, title: `T-${productId}`, quantity, unitPrice: 10 })), ...over,
});
const inv = (rows: [string, number][]) => rows.map(([id, stock]) => inventoryRow(id, { productId: id.split("::")[0], stock }));
const win = (orders: Record<string, unknown>[], rawCount?: number) => salesWindow(orders, { uid: UID, now: NOW, rawCount });

describe("salesWindow", () => {
  test("empty", () => {
    const w = win([]);
    assert.equal(w.ordersConsidered, 0);
    assert.equal(w.truncated, false);
    assert.equal(w.sold.size, 0);
  });
  test("counts only this store's delivered orders in the last 30 days, once each", () => {
    const dup = order([["a", 1]]);
    const w = win([
      order([["a", 2]]), dup, dup,
      order([["a", 5]], { vendorUid: "other" }),
      order([["a", 5]], { status: "CANCELLED" }),
      order([["a", 5]], { deliveredAt: NOW - 31 * DAY }),
      order([["a", 5]], { deliveredAt: NOW + DAY }),
    ]);
    assert.equal(w.ordersConsidered, 2);
    assert.equal(w.sold.get("a")!.qty, 3);
  });
  test("falls back to createdAt and flags truncation at the cap", () => {
    const o = order([["a", 1]], { deliveredAt: undefined, createdAt: NOW - 2 * DAY });
    assert.equal(win([o]).ordersConsidered, 1);
    assert.equal(win([o], INSIGHT_ORDER_LIMIT).truncated, true);
    assert.equal(win([o], INSIGHT_ORDER_LIMIT - 1).truncated, false);
  });
});

describe("recommendations", () => {
  test("empty states", () => {
    const r = computeRecommendations({ window: win([]), inventory: [] });
    assert.deepEqual(r.fastLowStock, []);
    assert.deepEqual(r.soldBeforeUnavailable, []);
    assert.equal(r.enoughHistory, false);
    assert.equal(r.minOrdersNeeded, 5);
  });
  test("enoughHistory needs 5 orders", () => {
    const few = Array.from({ length: MIN_ORDERS_NEEDED - 1 }, () => order([["a", 1]]));
    assert.equal(computeRecommendations({ window: win(few), inventory: [] }).enoughHistory, false);
    assert.equal(computeRecommendations({ window: win([...few, order([["a", 1]])]), inventory: [] }).enoughHistory, true);
  });
  test("fast low stock: >=3 sold and under 7 days cover, daysCover to 1 decimal", () => {
    const w = win([order([["fast", 30], ["slow", 2], ["ok", 30], ["edge", 30]])]);
    // fast: 30 sold, 1/day, stock 6 => 6.0 days. slow: only 2 sold. ok: stock 7 => exactly 7 days (not under). edge: stock 3 => 3.0
    const r = computeRecommendations({ window: w, inventory: inv([["fast", 6], ["slow", 1], ["ok", 7], ["edge", 3]]) });
    assert.deepEqual(r.fastLowStock.map((x) => [x.productId, x.daysCover]), [["edge", 3], ["fast", 6]].sort((a, b) => (a[0] as string).localeCompare(b[0] as string)));
    const w2 = win([order([["p", 7]])]);
    const r2 = computeRecommendations({ window: w2, inventory: inv([["p", 1]]) });
    assert.equal(r2.fastLowStock[0].daysCover, 4.3); // 1 / (7/30) = 4.2857
  });
  test("stock lines of options add up per product", () => {
    const w = win([order([["p", 30]])]);
    const r = computeRecommendations({ window: w, inventory: inv([["p::a", 2], ["p::b", 3]]) });
    assert.equal(r.fastLowStock[0].stock, 5);
  });
  test("sold before unavailable: out of stock and not listed, never both lists", () => {
    const w = win([order([["gone", 4], ["zero", 9], ["fine", 4]])]);
    const r = computeRecommendations({ window: w, inventory: inv([["zero", 0], ["fine", 100]]) });
    assert.deepEqual(r.soldBeforeUnavailable.map((x) => [x.productId, x.stock, x.reason]), [["zero", 0, "out_of_stock"], ["gone", null, "not_listed"]]);
    assert.deepEqual(r.fastLowStock, []);
  });
  test("sorted by units sold, capped at 20 each, catalogue name wins", () => {
    const items: [string, number][] = Array.from({ length: 25 }, (_, i) => [`p${i}`, i + 3]);
    const w = win([order(items)]);
    const r = computeRecommendations({ window: w, inventory: [], names: new Map([["p24", "Nice Serum"]]) });
    assert.equal(r.soldBeforeUnavailable.length, 20);
    assert.equal(r.soldBeforeUnavailable[0].productId, "p24");
    assert.equal(r.soldBeforeUnavailable[0].name, "Nice Serum");
    assert.ok(r.soldBeforeUnavailable.every((x, i, a) => i === 0 || a[i - 1].soldLast30 >= x.soldLast30));
    assert.equal(r.soldBeforeUnavailable[1].name, "T-p23");
  });
});

describe("restock", () => {
  test("empty", () => assert.deepEqual(computeRestock({ window: win([]), inventory: [] }), []));
  test("at or below the default threshold of 5, lowest first, with 30 day sales", () => {
    assert.equal(DEFAULT_RESTOCK_THRESHOLD, 5);
    const w = win([order([["a", 4], ["b", 9]])]);
    const items = computeRestock({ window: w, inventory: inv([["a", 5], ["b", 2], ["c", 6], ["d", 0]]) });
    assert.deepEqual(items.map((i) => [i.productId, i.stock, i.threshold, i.soldLast30]), [["d", 0, 5, 0], ["b", 2, 5, 9], ["a", 5, 5, 4]]);
  });
  test("a product with options is judged on its total stock", () => {
    assert.equal(computeRestock({ window: win([]), inventory: inv([["p::a", 4], ["p::b", 4]]) }).length, 0);
    assert.equal(computeRestock({ window: win([]), inventory: inv([["p::a", 2], ["p::b", 3]]) })[0].stock, 5);
  });
});

describe("offers", () => {
  const base = { type: "percent", value: 10, minSubtotal: 0, enabled: true, perCustomerLimit: 1 };
  const products = new Map([["p1", { name: "Serum", category: "serum" }], ["p2", { name: "Balm", category: "lip" }]]);
  const offers = (list: { id: string; data: unknown }[]) => computeOffers({ offers: list, products, now: NOW });
  test("empty", () => assert.deepEqual(offers([]), []));
  test("coupon vs promo, all products vs category", () => {
    const r = offers([
      { id: "c", data: { ...base, name: "Ten off", code: "TEN10", automatic: false, category: null, endsAt: NOW + DAY } },
      { id: "p", data: { ...base, name: "Lip week", code: null, automatic: true, category: "lip", maxDiscount: 100 } },
    ]);
    const coupon = r.find((o) => o.id === "c")!;
    assert.equal(coupon.type, "COUPON");
    assert.equal(coupon.code, "TEN10");
    assert.equal(coupon.appliesToAllProducts, true);
    assert.deepEqual(coupon.yourProducts, []);
    assert.equal(coupon.validUntil, new Date(NOW + DAY).toISOString());
    const promo = r.find((o) => o.id === "p")!;
    assert.equal(promo.type, "PROMO");
    assert.equal(promo.code, null);
    assert.equal(promo.validUntil, null);
    assert.deepEqual(promo.yourProducts, [{ productId: "p2", name: "Balm" }]);
  });
  test("drops disabled, not started, expired and malformed offers", () => {
    const ok = { ...base, name: "A", code: "AAA", automatic: false, category: null };
    const r = offers([
      { id: "off", data: { ...ok, enabled: false } },
      { id: "future", data: { ...ok, startsAt: NOW + DAY } },
      { id: "past", data: { ...ok, endsAt: NOW - 1 } },
      { id: "bad", data: { ...ok, value: 999 } },
      { id: "live", data: { ...ok, startsAt: NOW - DAY, endsAt: NOW + DAY } },
    ]);
    assert.deepEqual(r.map((o) => o.id), ["live"]);
    assert.equal(offerIsActive({ enabled: true, startsAt: null, endsAt: NOW } as never, NOW), false);
  });
  test("never exposes internal fields and caps at 50", () => {
    const list = Array.from({ length: 60 }, (_, i) => ({ id: `o${i}`, data: { ...base, name: `N${i}`, code: `CODE${i}`, automatic: false, category: null, totalLimit: 10, perCustomerLimit: 2, adminNote: "secret" } }));
    const r = offers(list);
    assert.equal(r.length, 50);
    assert.deepEqual(Object.keys(r[0]).sort(), ["appliesToAllProducts", "code", "description", "id", "title", "type", "validUntil", "yourProducts"]);
  });
});

// Stage 6 (shop side): availability from nearby store stock, and the opening-stock fields on product requests.
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  availabilityFor,
  computeAvailability,
  nearbyShortfall,
  parseAvailabilityRequest,
  resetAvailabilityCache,
  storeCanServe,
  AVAILABILITY_CACHE_MS,
  MAX_STORES_PER_PINCODE,
  type AvailabilityReader,
  type StockEntry,
} from "../../lib/catalog/availability";
import { isOfferFor } from "../../lib/vendor/orders";
import { parseProductRequest } from "../../lib/vendor/productRequests";
import type { OperatingVendor } from "../../lib/vendor/state";

const NOW = 1_800_000_000_000;
const PIN = "500001";

const vendor = (uid: string, over: Partial<OperatingVendor> = {}): OperatingVendor => ({
  uid, applicationId: `VAPP-${uid}`, storeName: `Secret Store ${uid}`, canOperate: true, approved: true,
  isOnline: true, lastSeenAt: NOW - 30_000, servicePincodes: [PIN], areaPincodes: null, ...over,
});
const line = (stock: number, isAvailable = true): StockEntry => ({ exists: true, stock, isAvailable });

function reader(stores: OperatingVendor[], shelves: Record<string, Record<string, StockEntry>>, options: Record<string, string[]> = {}, counter = { calls: 0 }): AvailabilityReader {
  return {
    async storesServing() { counter.calls++; return stores; },
    async optionIds(ids) { return new Map(ids.filter((i) => options[i]).map((i) => [i, options[i]])); },
    async stockLines(uid, keys) { return new Map(keys.filter((k) => shelves[uid]?.[k]).map((k) => [k, shelves[uid][k]])); },
  };
}
const ask = (r: AvailabilityReader, productIds: string[], variantIds: Record<string, string> = {}) =>
  computeAvailability(r, { pincode: PIN, productIds, variantIds }, NOW);

beforeEach(() => resetAvailabilityCache());

describe("eligibility reuses the order-offer rule", () => {
  test("storeCanServe agrees with isOfferFor on a fresh order", () => {
    const order = { status: "PLACED", createdAt: NOW, shippingAddress: { pincode: PIN } };
    const cases: Partial<OperatingVendor>[] = [{}, { isOnline: false }, { canOperate: false }, { lastSeenAt: NOW - 10 * 60_000 }, { lastSeenAt: null }, { servicePincodes: ["560001"] }, { areaPincodes: ["560001"] }];
    for (const c of cases) assert.equal(storeCanServe(vendor("a", c), PIN, NOW), isOfferFor(order, vendor("a", c), NOW), JSON.stringify(c));
  });
});

describe("availability", () => {
  test("available when an eligible store has stock", async () => {
    const r = await ask(reader([vendor("a")], { a: { p1: line(3) } }), ["p1"]);
    assert.deepEqual(r, { items: { p1: { available: true } } });
  });
  test("offline, wrong pincode, not operating: no store nearby", async () => {
    for (const over of [{ isOnline: false }, { servicePincodes: ["560001"] }, { canOperate: false }, { areaPincodes: ["560001"] }]) {
      const r = await ask(reader([vendor("a", over)], { a: { p1: line(5) } }), ["p1"]);
      assert.deepEqual(r.items.p1, { available: false, reason: "NO_STORE_NEARBY" }, JSON.stringify(over));
    }
  });
  test("no stores at all", async () => {
    assert.deepEqual((await ask(reader([], {}), ["p1"])).items.p1, { available: false, reason: "NO_STORE_NEARBY" });
  });
  test("stock 0, paused line, missing line: out of stock", async () => {
    const r = await ask(reader([vendor("a")], { a: { z: line(0), paused: line(9, false) } }), ["z", "paused", "missing"]);
    for (const id of ["z", "paused", "missing"]) assert.deepEqual(r.items[id], { available: false, reason: "OUT_OF_STOCK" }, id);
  });
  test("variant stock: chosen option decides", async () => {
    const rd = reader([vendor("a")], { a: { "p1::red": line(2), "p1::blue": line(0) } }, { p1: ["red", "blue"] });
    assert.equal((await ask(rd, ["p1"], { p1: "red" })).items.p1.available, true);
    assert.deepEqual((await ask(rd, ["p1"], { p1: "blue" })).items.p1, { available: false, reason: "OUT_OF_STOCK" });
  });
  test("no option chosen: any option in stock counts; the bare product line does not exist for optioned products", async () => {
    const rd = reader([vendor("a")], { a: { "p1::blue": line(1) } }, { p1: ["red", "blue"] });
    assert.equal((await ask(rd, ["p1"])).items.p1.available, true);
    const none = reader([vendor("a")], { a: { "p1::blue": line(0) } }, { p1: ["red", "blue"] });
    assert.equal((await ask(none, ["p1"])).items.p1.available, false);
  });
  test("two stores, one out of stock: still available", async () => {
    const rd = reader([vendor("a"), vendor("b")], { a: { p1: line(0) }, b: { p1: line(4) } });
    assert.equal((await ask(rd, ["p1"])).items.p1.available, true);
  });
  test("an offline store's stock does not count", async () => {
    const rd = reader([vendor("a", { isOnline: false }), vendor("b")], { a: { p1: line(50) }, b: { p1: line(0) } });
    assert.deepEqual((await ask(rd, ["p1"])).items.p1, { available: false, reason: "OUT_OF_STOCK" });
  });
  test("response never carries vendor identity or counts", async () => {
    const r = await ask(reader([vendor("a-uid-777")], { "a-uid-777": { p1: line(42), p2: line(0) } }), ["p1", "p2"]);
    const text = JSON.stringify(r);
    for (const secret of ["a-uid-777", "Secret Store", "VAPP", "42", "stock", "vendor"]) assert.ok(!text.includes(secret), secret);
  });
});

describe("fail-open and cache", () => {
  const boom: AvailabilityReader = { async storesServing() { throw new Error("firestore down"); }, async optionIds() { return new Map(); }, async stockLines() { return new Map(); } };
  test("any error answers available for all, degraded", async () => {
    const r = await availabilityFor(boom, { pincode: PIN, productIds: ["p1", "p2"], variantIds: {} }, NOW);
    assert.deepEqual(r, { items: { p1: { available: true }, p2: { available: true } }, degraded: true });
  });
  test("degraded results are not cached", async () => {
    await availabilityFor(boom, { pincode: PIN, productIds: ["p1"], variantIds: {} }, NOW);
    const counter = { calls: 0 };
    const r = await availabilityFor(reader([], {}, {}, counter), { pincode: PIN, productIds: ["p1"], variantIds: {} }, NOW + 1);
    assert.equal(r.degraded, undefined);
    assert.equal(counter.calls, 1);
  });
  test("cached 30 s per pincode and product set", async () => {
    const counter = { calls: 0 };
    const rd = reader([vendor("a")], { a: { p1: line(1) } }, {}, counter);
    const input = { pincode: PIN, productIds: ["p1"], variantIds: {} };
    await availabilityFor(rd, input, NOW);
    await availabilityFor(rd, input, NOW + AVAILABILITY_CACHE_MS - 1);
    assert.equal(counter.calls, 1);
    await availabilityFor(rd, input, NOW + AVAILABILITY_CACHE_MS + 1);
    assert.equal(counter.calls, 2);
    await availabilityFor(rd, { ...input, pincode: "560001" }, NOW + AVAILABILITY_CACHE_MS + 2);
    assert.equal(counter.calls, 3);
  });
});

describe("one store must fill the whole order", () => {
  const order = (...items: [string, number, string?][]) => ({ items: items.map(([productId, quantity, variantId]) => ({ productId, quantity, variantId: variantId ?? null })) });
  const check = (r: AvailabilityReader, o: Record<string, unknown>) => nearbyShortfall(r, o, PIN, NOW);
  test("a store that is on with enough stock passes, however long ago its app was seen", async () => {
    const rd = reader([vendor("a", { lastSeenAt: NOW - 9 * 86_400_000 })], { a: { p1: line(2), "p2::red": line(1) } });
    assert.deepEqual(await check(rd, order(["p1", 2], ["p2", 1, "red"])), []);
  });
  test("no store, or only a store that is off: every product", async () => {
    assert.deepEqual(await check(reader([], {}), order(["p1", 1], ["p2", 1])), ["p1", "p2"]);
    assert.deepEqual(await check(reader([vendor("a", { isOnline: false })], { a: { p1: line(5) } }), order(["p1", 1])), ["p1"]);
  });
  test("two stores that only fill it together: the fewest products to remove", async () => {
    const rd = reader([vendor("a"), vendor("b")], { a: { p1: line(5) }, b: { p2: line(5), p3: line(5) } });
    assert.deepEqual(await check(rd, order(["p1", 1], ["p2", 1], ["p3", 1])), ["p1"]);
  });
  test("quantity counts, and the same product on two lines is added up", async () => {
    const rd = reader([vendor("a")], { a: { p1: line(2), p2: line(9) } });
    assert.deepEqual(await check(rd, order(["p1", 3], ["p2", 1])), ["p1"]);
    assert.deepEqual(await check(rd, order(["p1", 1], ["p1", 2])), ["p1"]);
  });
  test("a store that declined the order does not count", async () => {
    const rd = reader([vendor("a")], { a: { p1: line(5) } });
    assert.deepEqual(await check(rd, { ...order(["p1", 1]), dispatch: { declinedBy: ["a"] } }), ["p1"]);
  });
  test("a failed read, or more stores than are read, lets the order through", async () => {
    const down = { ...reader([vendor("a")], {}), async stockLines(): Promise<never> { throw new Error("down"); } };
    assert.deepEqual(await check(down, order(["p1", 1])), []);
    assert.deepEqual(await check(reader(Array.from({ length: MAX_STORES_PER_PINCODE }, (_, i) => vendor(`v${i}`)), {}), order(["p1", 1])), []);
  });
  test("reads fresh every time", async () => {
    const counter = { calls: 0 };
    const rd = reader([vendor("a")], { a: { p1: line(5) } }, {}, counter);
    await check(rd, order(["p1", 1]));
    await check(rd, order(["p1", 1]));
    assert.equal(counter.calls, 2);
  });
});

describe("request parsing", () => {
  test("accepts a valid body, drops variant ids for unknown products", () => {
    const r = parseAvailabilityRequest({ pincode: " 500001 ", productIds: ["a", "b", "a"], variantIds: { a: "red", zzz: "x" } });
    assert.ok(r.ok);
    if (r.ok) assert.deepEqual(r.value, { pincode: "500001", productIds: ["a", "b"], variantIds: { a: "red" } });
  });
  test("rejects bad pincode, empty, too many, bad ids, bad shapes", () => {
    const bad = [null, [], { pincode: "5000", productIds: ["a"] }, { pincode: "500001", productIds: [] }, { pincode: "500001" },
      { pincode: "500001", productIds: Array.from({ length: 41 }, (_, i) => `p${i}`) }, { pincode: "500001", productIds: ["a b"] },
      { pincode: "500001", productIds: [3] }, { pincode: "500001", productIds: ["a"], variantIds: [] }, { pincode: "500001", productIds: ["a"], variantIds: { a: "Bad Id!" } }];
    for (const b of bad) assert.equal(parseAvailabilityRequest(b).ok, false, JSON.stringify(b));
    assert.equal(parseAvailabilityRequest({ pincode: "500001", productIds: Array.from({ length: 40 }, (_, i) => `p${i}`) }).ok, true);
  });
});

describe("route wiring (source check)", () => {
  const src = readFileSync(new URL("../../app/api/shop/catalog/availability/route.ts", import.meta.url), "utf8");
  test("IP rate limit runs before the body is read", () => {
    assert.match(src, /limitByIp\(req, "catalog-availability", \d+\)/);
    assert.ok(src.indexOf("limitByIp(") < src.indexOf("req.text()"));
  });
  test("body cap and no auth/vendor identity in the route", () => {
    assert.match(src, /MAX_AVAILABILITY_BODY_BYTES/);
    assert.ok(!/vendorUid|storeName|\.stock\b/.test(src));
  });
});

describe("product request opening stock", () => {
  const base = { name: "Glow Serum", brand: "Plum", category: "skincare", mrp: 499, reason: "Customers keep asking for it" };
  test("old callers unchanged: no opening fields in the parsed value", () => {
    const r = parseProductRequest(base);
    assert.ok(r.ok);
    if (r.ok) { assert.equal("openingStock" in r.value, false); assert.equal("openingAvailable" in r.value, false); }
  });
  test("accepts 0..100000 and booleans", () => {
    for (const n of [0, 1, 100000]) {
      const r = parseProductRequest({ ...base, openingStock: n, openingAvailable: n > 0 });
      assert.ok(r.ok);
      if (r.ok) { assert.equal(r.value.openingStock, n); assert.equal(r.value.openingAvailable, n > 0); }
    }
    const nul = parseProductRequest({ ...base, openingStock: null, openingAvailable: null });
    assert.ok(nul.ok);
  });
  test("rejects negative, fractional, huge, text, non-boolean", () => {
    for (const n of [-1, 1.5, 100001, "5", NaN, Infinity]) {
      const r = parseProductRequest({ ...base, openingStock: n });
      assert.ok(!r.ok && r.field === "openingStock", String(n));
    }
    for (const v of ["yes", 1, 0]) {
      const r = parseProductRequest({ ...base, openingAvailable: v });
      assert.ok(!r.ok && r.field === "openingAvailable", String(v));
    }
  });
  test("route stores the fields on the request doc", () => {
    const s = readFileSync(new URL("../../app/api/vendor/product-requests/route.ts", import.meta.url), "utf8");
    assert.match(s, /openingStock: input\.openingStock/);
    assert.match(s, /openingAvailable: input\.openingAvailable/);
  });
});

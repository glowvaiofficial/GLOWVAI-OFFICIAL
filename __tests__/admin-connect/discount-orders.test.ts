// Product discounts, coupons and the profit record, through the real order code on an in-memory store.
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { placeOrderCore } from "../../lib/shop/orderCore";
import { availableCoupons, resolveBag } from "../../lib/shop/offerResolve";
import { priceBag } from "../../lib/shop/pricedBag";
import { resetPricingCacheForTests } from "../../lib/shop/pricingStore";
import { orderItems } from "../../lib/vendor/orders";
import type { AvailabilityReader } from "../../lib/catalog/availability";

type Doc = Record<string, unknown>;
const NOW = 1_800_000_000_000;
const at = (d: Doc | undefined, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], d);

function memory(seed: Record<string, Doc>) {
  const docs = new Map(Object.entries(seed));
  const snap = (path: string) => ({ id: path.split("/").pop()!, ref: ref(path), exists: docs.has(path), data: () => docs.get(path), get: (k: string) => at(docs.get(path), k) });
  type Filter = [string, string, unknown];
  const query = (col: string, fs: Filter[]): Doc => {
    const rows = () => [...docs.keys()].filter((p) => p.startsWith(`${col}/`) && p.split("/").length === col.split("/").length + 1)
      .filter((p) => fs.every(([f, op, v]) => { const x = at(docs.get(p), f); return op === "==" ? x === v : op === "in" ? (v as unknown[]).includes(x) : op === "array-contains" ? Array.isArray(x) && x.includes(v) : false; }));
    const self: Doc = { where: (f: string, op: string, v: unknown) => query(col, [...fs, [f, op, v]]), get: async () => { const d = rows().map(snap); return { docs: d, empty: d.length === 0, size: d.length }; }, count: () => ({ get: async () => ({ data: () => ({ count: rows().length }) }) }) };
    for (const m of ["limit", "orderBy", "select", "startAfter"]) self[m] = () => self;
    return self;
  };
  function ref(path: string): Doc { return { path, id: path.split("/").pop(), get: async () => snap(path), set: async (d: Doc) => { docs.set(path, d); }, collection: (c: string) => col(`${path}/${c}`) }; }
  const col = (path: string): Doc => ({ ...query(path, []), doc: (id: string) => ref(`${path}/${id}`) });
  const getAll = async (...refs: { path: string }[]) => refs.map((r) => snap(r.path));
  const store = {
    collection: col, doc: ref, getAll,
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const writes: (() => void)[] = [];
      const out = await fn({
        get: (r: { get: () => Promise<unknown> }) => { assert.equal(writes.length, 0, "reads come before writes"); return r.get(); },
        getAll,
        create: (r: { path: string }, d: Doc) => writes.push(() => docs.set(r.path, d)),
        set: (r: { path: string }, d: Doc, o?: { merge?: boolean }) => writes.push(() => docs.set(r.path, o?.merge ? { ...docs.get(r.path), ...d } : d)),
        update: (r: { path: string }, d: Doc) => writes.push(() => docs.set(r.path, { ...docs.get(r.path), ...d })),
      });
      writes.forEach((w) => w());
      return out;
    },
  };
  return { store: store as never, docs };
}
const shelf: AvailabilityReader = {
  async storesServing() { return [{ uid: "a", applicationId: "VAPP-a", storeName: "A", canOperate: true, approved: true, isOnline: true, lastSeenAt: null, servicePincodes: ["500001"], areaPincodes: null }]; },
  async optionIds() { return new Map(); },
  async stockLines(_uid, keys) { return new Map(keys.map((k) => [k, { exists: true, stock: 50, isAvailable: true }])); },
};
const product = { productName: "Serum", brandName: "Plum", brandPrice: 500, mrp: 500, status: "PUBLISHED", category: "Skincare", stock: 100 };
const rules = (...list: Doc[]) => ({ rules: list.map((r, i) => ({ id: `rule-${i}`, scope: "all", target: null, percent: 10, startsAt: 1, endsAt: null, enabled: true, ...r })) });
const DISCOUNTS = "admin_config/productDiscounts";
const address = { name: "Asha", phone: "9000000000", fullAddress: "1 Main Road", city: "Hyderabad", pincode: "500001", landmark: "", area: "" };
const line = (quantity = 1, productId = "p1") => ({ productId, variantId: null, quantity });
const place = (m: ReturnType<typeof memory>, over: Doc = {}) =>
  placeOrderCore(m.store, { uid: "u1", phone: "+919000000001", deviceId: "device-aaaaaaaaaaaa", lines: [line()], addressId: null, address, deliverySlotId: null, paymentMethod: "COD", couponCode: "", tipRaw: 0, coinsRequested: 0, now: NOW, availability: shelf, defer: () => undefined, ...over } as never);
const orderOf = (m: ReturnType<typeof memory>, r: Awaited<ReturnType<typeof place>>) => {
  assert.ok(r.ok, JSON.stringify(r));
  return m.docs.get(`orders/${r.body.orderId}`)! as Doc & { items: Doc[]; pricing: Doc };
};
const refused = (r: Awaited<ReturnType<typeof place>>) => { assert.ok(!r.ok); return `${r.code}: ${r.error}`; };
const offer = (over: Doc = {}) => ({ code: "SAVE", automatic: false, name: "Save", type: "flat", value: 50, maxDiscount: null, minSubtotal: 0, category: null, startsAt: null, endsAt: null, enabled: true, perCustomerLimit: 1, totalLimit: null, ...over });

beforeEach(resetPricingCacheForTests);

describe("orders with product discounts", () => {
  test("the order stores the MRP, the discount and the price; the profit is kept apart from the order", async () => {
    const m = memory({ "products/p1": product, [DISCOUNTS]: rules({ percent: 20 }) });
    const r = await place(m, { lines: [line(2)] });
    const o = orderOf(m, r);
    assert.deepEqual([o.items[0].mrp, o.items[0].unitPrice, o.items[0].listPrice, o.items[0].discountPercent, o.items[0].discountId], [500, 400, 500, 20, "rule-0"]);
    assert.equal(o.pricing.subtotal, 800);
    const profit = m.docs.get(`orderProfit/${o.orderId}`) as { result: Doc };
    assert.deepEqual([profit.result.vendor, profit.result.productDiscount], [750, 200]);
    // Nothing about cost or profit in the order (which every app reads) or in the answer to the app.
    assert.doesNotMatch(JSON.stringify([o, r]), /profit|margin|vendorPercent|deliveryCost|packingCost/i);
    // The store sees and is paid on the price without GlowVai's discount.
    assert.equal(orderItems(o)[0].unitPrice, 500);
  });
  test("changing or ending the discount later never changes the order", async () => {
    const m = memory({ "products/p1": product, [DISCOUNTS]: rules() });
    const first = orderOf(m, await place(m));
    const copy = structuredClone([first, m.docs.get(`orderProfit/${first.orderId}`)]);
    m.docs.set(DISCOUNTS, rules({ percent: 30 }));
    m.docs.set("admin_config/profitSettings", { deliveryCost: 500 });
    assert.equal(orderOf(m, await place(m, { uid: "u2" })).items[0].unitPrice, 350);
    assert.deepEqual([m.docs.get(`orders/${first.orderId}`), m.docs.get(`orderProfit/${first.orderId}`)], copy);
  });
  test("a discount that ends while the item is in the cart: the order stops and says the price was updated", async () => {
    const m = memory({ "products/p1": product, [DISCOUNTS]: rules({ endsAt: NOW }) });
    const before = await priceBag(m.store, [line()], "u1", NOW - 1);
    assert.ok(before.ok && before.subtotal === 450);
    assert.match(refused(await place(m, { expectedItemTotal: 450 })), /^PRICE_CHANGED: Price updated/);
    assert.equal(orderOf(m, await place(m, { expectedItemTotal: 500 })).pricing.subtotal, 500);
  });
  test("a discount saved between pricing and writing the order stops it", async () => {
    const m = memory({ "products/p1": product, [DISCOUNTS]: rules() });
    const store = m.store as { runTransaction: (fn: never) => Promise<unknown> };
    const run = store.runTransaction;
    store.runTransaction = (fn) => { m.docs.set(DISCOUNTS, rules({ percent: 5 })); return run(fn); };
    assert.match(refused(await place(m)), /^PRICE_CHANGED/);
  });
  test("a flash sale and a discount never add up: the lower price is charged", async () => {
    const sale = (discountPercent: number) => ({ "products/p1": product, [DISCOUNTS]: rules({ percent: 20 }), "flashSales/sale-0001": { name: "Flash", productIds: ["p1"], discountPercent, startsAt: 1, endsAt: NOW + 1, stockCap: null, perCustomerLimit: 5, enabled: true } });
    for (const [percent, total] of [[40, 300], [10, 400]]) {
      resetPricingCacheForTests();
      const m = memory(sale(percent));
      assert.equal(orderOf(m, await place(m)).pricing.subtotal, total);
    }
  });
});

describe("coupons", () => {
  const withOffer = (over: Doc = {}, more: Record<string, Doc> = {}) => memory({ "products/p1": product, "offers/offer-01": offer(over), ...more });
  const use = (m: ReturnType<typeof memory>, over: Doc = {}) => place(m, { couponCode: "SAVE", ...over });

  test("coupon and product discount together: the coupon comes off after the discount", async () => {
    const m = withOffer({ type: "percent", value: 10, maxDiscount: 100 }, { [DISCOUNTS]: rules({ percent: 20 }) });
    const o = orderOf(m, await use(m));
    assert.deepEqual([o.pricing.subtotal, o.pricing.discountAmount, o.couponCode, o.offerId], [400, 40, "SAVE", "offer-01"]);
  });
  test("a coupon that does not combine works only on items at full price", async () => {
    const other = { ...product, category: "Hair" };
    const m = withOffer({ type: "percent", value: 10, combineWithDiscount: false }, { "products/p2": other, [DISCOUNTS]: rules({ scope: "category", target: "Skincare" }) });
    assert.match(refused(await use(m)), /already have a discount/);
    assert.equal(orderOf(m, await use(m, { lines: [line(), line(1, "p2")] })).pricing.discountAmount, 50);
  });
  test("each refusal says why", async () => {
    const why = async (over: Doc, input: Doc = {}) => refused(await use(withOffer(over), input)).replace("COUPON_INVALID: ", "");
    assert.equal(await why({ endsAt: NOW - 1 }), "This offer has ended.");
    assert.equal(await why({ startsAt: NOW + 1 }), "This offer has not started yet.");
    assert.equal(await why({ enabled: false }), "That coupon code is not valid.");
    assert.equal(await why({ minSubtotal: 600 }), "Minimum order ₹600. Add ₹100 more to use this code.");
    assert.equal(await why({ productIds: ["other"] }), "This code does not apply to the items in your bag.");
    assert.equal(await why({ categories: ["Hair"] }), "This code does not apply to the items in your bag.");
    assert.equal(await why({ customers: ["9111111111"] }), "This code is not for this account.");
    assert.equal(await why({}, { couponCode: "NOPE" }), "That coupon code is not valid.");
  });
  test("a code for chosen customers works by phone number or account", async () => {
    for (const customers of [["90000 00001"], ["u1"]]) { const m = withOffer({ customers }); assert.equal(orderOf(m, await use(m)).pricing.discountAmount, 50); }
  });
  test("second use, total limit, and a cancelled or refunded order giving its use back", async () => {
    const m = withOffer({ totalLimit: 1 });
    const first = orderOf(m, await use(m));
    assert.match(refused(await use(m)), /fully used|already used/);
    assert.match(refused(await use(m, { uid: "u2" })), /fully used/);
    m.docs.set(`orders/${first.orderId}`, { ...first, status: "CANCELLED" });
    const second = orderOf(m, await use(m, { uid: "u2" }));
    m.docs.set(`orders/${second.orderId}`, { ...second, payment: { method: "ONLINE", status: "REFUNDED" } });
    orderOf(m, await use(m, { uid: "u3" }));
  });
  test("a first-order coupon: one per account, phone number and device", async () => {
    const m = withOffer({ firstOrderOnly: true });
    const first = orderOf(m, await use(m));
    const other = { uid: "u2", phone: "+919000000002", deviceId: "device-bbbbbbbbbbbb" };
    const ONLY = /first order only/;
    assert.match(refused(await use(m)), /first order only|already used/);
    assert.match(refused(await use(m, { ...other, phone: "+919000000001" })), ONLY);
    assert.match(refused(await use(m, { ...other, deviceId: "device-aaaaaaaaaaaa" })), ONLY);
    assert.ok([...m.docs.keys()].filter((k) => k.startsWith("couponClaims/")).every((k) => !/9000000001|aaaa/.test(k + JSON.stringify(m.docs.get(k)))));
    orderOf(m, await use(m, other));
    m.docs.set(`orders/${first.orderId}`, { ...first, status: "CANCELLED" });
    orderOf(m, await use(m, { uid: "u3" }));
  });
  test("FIRST is the shop's own first-order coupon until the admin saves one with that code", async () => {
    const lines = [{ productId: "p1", category: "Skincare", total: 800 }];
    const bag = (m: ReturnType<typeof memory>) => resolveBag(m.store, { rawCode: "FIRST", lines, uid: "u1", now: NOW });
    const own = await bag(memory({}));
    assert.ok(own.ok && own.chosen?.discount === 50);
    const paused = await bag(memory({ "offers/offer-01": offer({ code: "FIRST", enabled: false }) }));
    assert.ok(!paused.ok);
  });
  test("the list shows what this customer can use, and never a private or hidden code", async () => {
    const m = memory({
      "offers/a-000001": offer({ code: "SAVE" }), "offers/b-000001": offer({ code: "BIG", value: 90, minSubtotal: 900 }),
      "offers/c-000001": offer({ code: "SECRET", listed: false }), "offers/d-000001": offer({ code: "THEIRS", customers: ["9111111111"] }), "offers/e-000001": offer({ code: "OVER", endsAt: NOW - 1 }),
    });
    const list = await availableCoupons(m.store, { lines: [{ productId: "p1", category: "Skincare", total: 500 }], uid: "u1", phone: "9000000001", now: NOW });
    assert.deepEqual(list.map((c) => [c.code, c.saving, c.reason]), [
      ["SAVE", 50, null],
      ["BIG", 0, "Minimum order ₹900. Add ₹400 more to use this code."],
      ["FIRST", 0, "Minimum order ₹699. Add ₹199 more to use this code."],
    ]);
    assert.deepEqual(Object.keys(list[0]).sort(), ["code", "endsAt", "label", "reason", "saving"]);
  });
});

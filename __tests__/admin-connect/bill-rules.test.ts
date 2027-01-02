// The owner's bill rules, through the real order code on an in-memory store.
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { placeOrderCore } from "../../lib/shop/orderCore";
import { priceBag } from "../../lib/shop/pricedBag";
import { resetPricingCacheForTests } from "../../lib/shop/pricingStore";
import { resetBillRulesCacheForTests } from "../../lib/shop/billStore";
import { addItemsCore } from "../../lib/shop/addItemsCore";
import { billShownBy, billSignature, cleanBillRules, DEFAULT_BILL_RULES } from "../../lib/shop/bill";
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

beforeEach(() => { resetPricingCacheForTests(); resetBillRulesCacheForTests(); });

const SHOWN = billSignature(DEFAULT_BILL_RULES);
const at_ = (price: number) => ({ "products/p1": { ...product, brandPrice: price, mrp: price } });
// A customer who ordered before, so the first-order discount is out of the way.
const REPEAT = { "orders/OLD": { userId: "u1", status: "DELIVERED", couponCode: null } };
const bill = (m: ReturnType<typeof memory>, r: Awaited<ReturnType<typeof place>>) => {
  const p = orderOf(m, r).pricing;
  return [p.subtotal, p.discountAmount, p.deliveryFee, p.grandTotal];
};
const shown = (m: ReturnType<typeof memory>, over: Doc = {}) => place(m, { billShown: SHOWN, ...over });

describe("the bill of the app spec (U7)", () => {
  test("its example bills, without the Bharosa fee", async () => {
    for (const [price, first, want] of [
      [210, true, [210, 0, 50, 260]],
      [300, true, [300, 50, 50, 300]],
      [950, false, [950, 0, 0, 950]],
      [400, false, [400, 0, 50, 450]],
      [1050, false, [1050, 0, 0, 1050]],
    ] as const) {
      const m = memory({ ...at_(price), ...(first ? {} : REPEAT) });
      assert.deepEqual(bill(m, await shown(m)), want);
    }
  });
  test("a ₹99 order goes through, whatever minimum was saved before", async () => {
    const m = memory({ ...at_(99), "admin_config/orderRules": { minOrderValue: 199, packagingFee: 10, handlingFee: 5 } });
    assert.deepEqual(bill(m, await shown(m)), [99, 0, 50, 149]);
  });
  test("below ₹250 before discounts nothing comes off: no product discount, flash sale, first order or code", async () => {
    const all = { [DISCOUNTS]: rules({ percent: 20 }), "offers/offer-01": offer(), "flashSales/sale-0001": { name: "Flash", productIds: ["p1"], discountPercent: 40, startsAt: 1, endsAt: NOW + 1, stockCap: null, perCustomerLimit: 5, enabled: true } };
    const m = memory({ ...at_(249), ...all });
    assert.match(refused(await shown(m, { couponCode: "SAVE" })), /^COUPON_INVALID: Orders under ₹250/);
    const o = orderOf(m, await shown(m, { expectedItemTotal: 249 }));
    assert.deepEqual([o.pricing.subtotal, o.pricing.discountAmount, o.items[0].unitPrice, o.items[0].flashSaleId, o.couponCode], [249, 0, 249, null, null]);
    // ₹250 before discounts is enough, also when the discount takes it below.
    const n = memory({ ...at_(250), [DISCOUNTS]: rules({ percent: 20 }), ...REPEAT });
    assert.deepEqual(bill(n, await shown(n)), [200, 0, 50, 250]);
  });
  test("free delivery counts the items after every discount", async () => {
    const m = memory(at_(740));
    assert.deepEqual(bill(m, await shown(m)), [740, 50, 50, 740]);
    const n = memory(at_(750));
    assert.deepEqual(bill(n, await shown(n)), [750, 50, 0, 700]);
  });
  test("the first-order discount is given once", async () => {
    const m = memory(at_(300));
    assert.equal(orderOf(m, await shown(m)).couponCode, "FIRST");
    assert.deepEqual(bill(m, await shown(m)), [300, 0, 50, 350]);
  });
  test("the admin's own numbers are used, and a screen with other numbers is refused", async () => {
    const mine = { freeDeliveryFrom: 400, deliveryFee: 30, noDiscountBelow: 100, firstOrderDiscount: 0 };
    const m = memory({ ...at_(300), "admin_config/billRules": mine });
    assert.match(refused(await shown(m)), /^PRICE_CHANGED/);
    assert.deepEqual(bill(m, await shown(m, { billShown: "400/30/100/0" })), [300, 0, 30, 330]);
  });
  test("an older app keeps the bill it shows", async () => {
    const m = memory({ ...at_(300), "admin_config/billRules": { deliveryFee: 90 } });
    assert.deepEqual(bill(m, await place(m, { freeDeliveryAbove: 699 })), [300, 0, 29, 329]);
  });
  test("adding an item that reaches the limit makes the delivery free, by the order's own rules", async () => {
    const m = memory({ ...at_(650), "products/p2": { ...product, brandPrice: 100, mrp: 100 }, ...REPEAT });
    const o = orderOf(m, await shown(m));
    assert.equal(o.pricing.deliveryFee, 50);
    m.docs.set("admin_config/billRules", { freeDeliveryFrom: 5000 });
    const r = await addItemsCore(m.store, { uid: "u1", orderId: String(o.orderId), lines: [line(1, "p2")], requestId: "r1", now: NOW, availability: shelf });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual([r.pricing.subtotal, r.pricing.deliveryFee, r.pricing.grandTotal], [750, 0, 750]);
  });
});

describe("the rules themselves", () => {
  test("a missing or odd value is the default, never a free delivery by mistake", () => {
    assert.deepEqual(cleanBillRules(null), DEFAULT_BILL_RULES);
    assert.deepEqual(cleanBillRules({ deliveryFee: "x", freeDeliveryFrom: -1, noDiscountBelow: null, firstOrderDiscount: 20.4 }), { ...DEFAULT_BILL_RULES, firstOrderDiscount: 20 });
    assert.equal(cleanBillRules({ deliveryFee: 9e9 }).deliveryFee, 500);
  });
  test("only a well-formed header counts", () => {
    const h = (v: string | null) => billShownBy({ get: () => v });
    assert.equal(h("700/50/250/50"), "700/50/250/50");
    for (const bad of [null, "", "1", "700/50/250", "a/b/c/d"]) assert.equal(h(bad), null);
  });
  test("the cart quote prices a small bag without discounts", async () => {
    const m = memory({ ...at_(200), [DISCOUNTS]: rules({ percent: 20 }) });
    const bag = await priceBag(m.store, [line()], null, NOW, DEFAULT_BILL_RULES);
    assert.ok(bag.ok && bag.subtotal === 200 && !bag.discountsAllowed);
    const old = await priceBag(m.store, [line()], null, NOW);
    assert.ok(old.ok && old.subtotal === 160);
  });
});

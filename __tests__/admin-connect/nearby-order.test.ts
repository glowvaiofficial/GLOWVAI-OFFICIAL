// An order is refused when no open store near the pincode can fill it: before the payment starts and before any write.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { placeOrderCore } from "../../lib/shop/orderCore";
import { addItemsCore } from "../../lib/shop/addItemsCore";
import type { AvailabilityReader } from "../../lib/catalog/availability";

type Doc = Record<string, unknown>;
const NOW = 1_800_000_000_000;
const MESSAGE = "Some items are unavailable near you right now. Remove them or try again later.";

// Documents by path. Every query is empty. A transaction throws "WROTE": reaching it means the check let the order through.
function fakeStore(docs: Record<string, Doc>) {
  const snap = (path: string) => ({ id: path.split("/").pop()!, exists: docs[path] !== undefined, data: () => docs[path], get: (k: string) => docs[path]?.[k] });
  const ref = (path: string): Doc => ({ path, get: async () => snap(path), collection: (c: string) => col(`${path}/${c}`) });
  const col = (path: string): Doc => {
    const query: Doc = { doc: (id: string) => ref(`${path}/${id}`), get: async () => ({ docs: [], empty: true, size: 0 }) };
    for (const m of ["where", "limit", "orderBy", "select"]) query[m] = () => query;
    return query;
  };
  return {
    collection: col,
    doc: ref,
    getAll: async (...refs: { path: string }[]) => refs.map((r) => snap(r.path)),
    runTransaction: async () => { throw new Error("WROTE"); },
  };
}
const shelf = (stock: number | null): AvailabilityReader => ({
  async storesServing() {
    return stock === null ? [] : [{ uid: "a", applicationId: "VAPP-a", storeName: "A", canOperate: true, approved: true, isOnline: true, lastSeenAt: null, servicePincodes: ["500001"], areaPincodes: null }];
  },
  async optionIds() { return new Map(); },
  async stockLines(_uid, keys) { return new Map(keys.map((k) => [k, { exists: true, stock: stock ?? 0, isAvailable: true }])); },
});

const product = { productName: "Serum", brandName: "Plum", brandPrice: 500, mrp: 600, status: "PUBLISHED", category: "skincare" };
const address = { name: "Asha", phone: "9000000000", fullAddress: "1 Main Road", city: "Hyderabad", pincode: "500001", landmark: "", area: "" };
const input = { uid: "u1", lines: [{ productId: "p1", variantId: null, quantity: 1 }], addressId: null, address, deliverySlotId: null, paymentMethod: "COD", couponCode: "", tipRaw: 0, coinsRequested: 0, now: NOW };
const place = (docs: Record<string, Doc>, over: Doc) => placeOrderCore(fakeStore({ "products/p1": product, ...docs }) as never, { ...input, ...over } as never);

describe("placing an order no nearby store can fill", () => {
  test("is refused with the product ids, before an online payment starts", async () => {
    let started = 0;
    const r = await place({}, { paymentMethod: "ONLINE", availability: shelf(null), startPayment: async () => { started++; return { id: "x", amount: 1, currency: "INR" }; } });
    assert.deepEqual(r, { ok: false, status: 409, code: "UNAVAILABLE_NEARBY", error: MESSAGE, unavailableProductIds: ["p1"] });
    assert.equal(started, 0);
  });
  test("leaves the customer's other unpaid order alone, and does not hand it back to be paid", async () => {
    // Every order query finds the unpaid order; any transaction would close or reuse it.
    const unpaid = { userId: "u1", status: "PAYMENT_PENDING", payment: { method: "ONLINE", status: "PENDING" }, razorpayOrderId: "rzp1", bagKey: "other", createdAt: NOW, pricing: { grandTotal: 1 } };
    const base = fakeStore({ "products/p1": product });
    let writes = 0;
    const store = {
      ...base,
      collection: (c: string) => {
        const col = base.collection(c);
        if (c === "orders") col.get = async () => ({ docs: [{ id: "GV-0", data: () => unpaid }], empty: false, size: 1 });
        return col;
      },
      runTransaction: async () => { writes++; throw new Error("WROTE"); },
    };
    const go = (stock: number) => placeOrderCore(store as never, { ...input, availability: shelf(stock) } as never);
    const refused = await go(0);
    assert.ok(!refused.ok && refused.code === "UNAVAILABLE_NEARBY");
    assert.equal(writes, 0);
    await assert.rejects(go(3), /WROTE/);
    assert.equal(writes, 2); // the unpaid order is closed, then the new one is written
  });
  test("goes on to the order write when a store can fill it", async () => {
    await assert.rejects(place({}, { availability: shelf(3) }), /WROTE/);
  });
  test("a repeated subscription run finds its order instead of recording a skip", async () => {
    const run = { subscriptionId: "s1", orderId: "GV-1", availability: shelf(0) };
    const again = await place({ "orders/GV-1": { userId: "u1" } }, run);
    assert.ok(!again.ok && again.code === "DUPLICATE");
    const first = await place({}, run);
    assert.ok(!first.ok && first.code === "UNAVAILABLE_NEARBY");
  });
});

describe("the delivery time the customer agreed to", () => {
  const MIN = 60_000;
  const instant = { mode: "INSTANT", etaMinutes: 30, etaAt: NOW + 30 * MIN, headline: "Delivery in 30 minutes", notice: null };
  const later = { mode: "LATER_TODAY", etaMinutes: 60, etaAt: NOW + 60 * MIN, headline: "Delivery in about 1 hour", notice: { title: "Delivery in about 1 hour", body: "The store is briefly unavailable." } };
  const go = (live: unknown, over: Doc = {}) => place({}, { availability: shelf(3), showsPromise: true, readPromise: async () => live, ...over });

  test("an order is refused, unwritten and unpaid, when the time got later or was never shown", async () => {
    let started = 0;
    const startPayment = async () => { started++; return { id: "x", amount: 1, currency: "INR" }; };
    for (const promise of [{ mode: "INSTANT", etaAt: NOW + 30 * MIN }, null]) {
      const r = await go(later, { promise, paymentMethod: "ONLINE", startPayment });
      assert.ok(!r.ok && r.code === "PROMISE_CHANGED" && r.status === 409);
      assert.deepEqual(r.promise, later);
    }
    assert.equal(started, 0);
  });
  test("it goes on when the customer agreed, when it got sooner, and when the time cannot be read", async () => {
    await assert.rejects(go(later, { promise: { mode: "LATER_TODAY", etaAt: NOW + 60 * MIN } }), /WROTE/);
    await assert.rejects(go(instant, { promise: { mode: "LATER_TODAY", etaAt: NOW + 60 * MIN } }), /WROTE/);
    await assert.rejects(go(instant), /WROTE/);
    await assert.rejects(go(null), /WROTE/);
    await assert.rejects(go(null, { readPromise: async () => { throw new Error("down"); } }), /WROTE/);
  });
  test("an app that shows no delivery time is never stopped by it, and never waits for a store that is off", async () => {
    await assert.rejects(place({}, { availability: shelf(3), readPromise: async () => later }), /WROTE/);
    const off: AvailabilityReader = { ...shelf(3), storesServing: async () => (await shelf(3).storesServing("500001")).map((s) => ({ ...s, isOnline: false })) };
    const old = await place({}, { availability: off });
    assert.ok(!old.ok && old.code === "UNAVAILABLE_NEARBY");
    await assert.rejects(go(later, { availability: off, promise: { mode: "LATER_TODAY", etaAt: NOW + 60 * MIN } }), /WROTE/);
  });
});

describe("adding items to an order", () => {
  const order = { userId: "u1", status: "PLACED", vendorId: null, vendorStatus: "PENDING", payment: { method: "COD" }, items: [{ productId: "p0", variantId: null, quantity: 1 }], shippingAddress: { pincode: "500001" }, addItemRequests: ["request-old"] };
  const add = (requestId: string, stock: number) => addItemsCore(fakeStore({ "orders/GV-1": order }) as never, { uid: "u1", orderId: "GV-1", lines: [{ productId: "p1", variantId: null, quantity: 2 }], requestId, now: NOW, availability: shelf(stock) });
  test("is refused when the store lacks the added items", async () => {
    assert.deepEqual(await add("request-new", 1), { ok: false, status: 409, code: "UNAVAILABLE_NEARBY", error: MESSAGE, unavailableProductIds: ["p1"] });
  });
  test("goes on when it can be filled, and a request already applied is never refused here", async () => {
    await assert.rejects(add("request-new", 2), /WROTE/);
    await assert.rejects(add("request-old", 0), /WROTE/);
  });
});

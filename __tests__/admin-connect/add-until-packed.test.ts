// Items added to an order after a store accepted it, and to an order already paid online.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { addItemsCore } from "../../lib/shop/addItemsCore";
import { settleAddOn, startAddOnPayment } from "../../lib/shop/addOnPayment";
import { capturedPaise, extraPaidPaise, planRefund } from "../../lib/shop/refunds";

type Doc = Record<string, unknown>;
const NOW = 1_800_000_000_000;
const at = (d: Doc | undefined, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], d);
// Firestore's dotted keys.
const patched = (old: Doc | undefined, d: Doc): Doc => {
  const out: Doc = { ...old };
  for (const [k, v] of Object.entries(d)) {
    const [a, b] = k.split(".");
    if (b) out[a] = { ...(out[a] as Doc), [b]: v };
    else out[a] = v;
  }
  return out;
};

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
        update: (r: { path: string }, d: Doc) => writes.push(() => docs.set(r.path, patched(docs.get(r.path), d))),
      });
      writes.forEach((w) => w());
      return out;
    },
  };
  return { store: store as never, docs };
}

const BILL = { freeDeliveryFrom: 700, deliveryFee: 50, noDiscountBelow: 250, firstOrderDiscount: 50 };
const product = (price: number): Doc => ({ productName: "Item", brandName: "Plum", brandPrice: price, mrp: price, status: "PUBLISHED", category: "skincare" });
const order = (items: number, over: Doc = {}): Doc => ({
  orderId: "GV-1", userId: "u1", status: "VENDOR_ACCEPTED", vendorStatus: "ACCEPTED", vendorId: "VAPP-a", vendorUid: "a", payment: { method: "COD", status: "PENDING" },
  items: [{ productId: "p1", variantId: null, quantity: 1, unitPrice: items, totalPrice: items }], shippingAddress: { pincode: "500001" },
  pricing: { subtotal: items, itemTotal: items, deliveryFee: items >= 700 ? 0 : 50, discountAmount: 0, tip: 0, coinsRedeemed: 0, grandTotal: items + (items >= 700 ? 0 : 50), bill: BILL },
  stockReservation: { vendorUid: "a", items: [{ productId: "p1", variantId: null, quantity: 1 }], platform: [], releasedAt: null }, ...over,
});
const PAID = { payment: { method: "ONLINE", status: "PAID", paymentId: "pay_main" } };
const world = (o: Doc, price = 100, stock = 5) => memory({ "orders/GV-1": o, "products/p1": product(650), "products/p2": product(price), "vendors/a/vendorInventory/p2": { stock, isAvailable: true } });
type World = ReturnType<typeof world>;
const add = (m: World, requestId = "request-1", quantity = 1) => addItemsCore(m.store, { uid: "u1", orderId: "GV-1", lines: [{ productId: "p2", variantId: null, quantity }], requestId, now: NOW });
const gate = { create: async (rupees: number) => ({ id: "order_x", amount: Math.round(rupees * 100), currency: "INR" }), configured: () => true, keyId: () => "key" };
const start = (m: World, paise: number) => startAddOnPayment(m.store, { uid: "u1", orderId: "GV-1", requestId: "request-1", lines: [{ productId: "p2", variantId: null, quantity: 1 }], paise, now: NOW }, gate);
function told() {
  const log: string[] = [];
  return { log, tell: { raise: async (_s: unknown, i: { kind: string }) => { log.push(i.kind); }, store: async (_o: string, k: string) => { log.push(k); }, after: async (_l: string, w: () => Promise<unknown>) => { await w(); } } as never };
}
const settle = (m: World, tell: never, over: Doc = {}) => settleAddOn(m.store, { razorpayOrderId: "order_x", paymentId: "pay_extra", uid: "u1", now: NOW, ...over }, tell);
const saved = (m: World) => m.docs.get("orders/GV-1") as Doc & { pricing: Doc; payment: Doc; items: Doc[]; stockReservation: Doc };

describe("after a store accepted the order", () => {
  test("the item comes off that store's shelf and is kept for a later cancel; free delivery from the limit", async () => {
    const m = world(order(650));
    const r = await add(m);
    assert.ok(r.ok && r.duePaise === undefined, JSON.stringify(r));
    assert.deepEqual([saved(m).pricing.deliveryFee, saved(m).pricing.grandTotal], [0, 750]);
    assert.equal(m.docs.get("vendors/a/vendorInventory/p2")?.stock, 4);
    assert.deepEqual(saved(m).stockReservation.items, [{ productId: "p1", variantId: null, quantity: 1 }, { productId: "p2", variantId: null, quantity: 1 }]);
    const again = await add(m);
    assert.ok(again.ok && again.replay);
    assert.equal(m.docs.get("vendors/a/vendorInventory/p2")?.stock, 4);
  });
  test("refused, with nothing changed, when that store does not have it, it is packed, or staff cancelled it", async () => {
    const short = world(order(650), 100, 1);
    const r = await add(short, "request-1", 2);
    assert.ok(!r.ok && r.code === "UNAVAILABLE_NEARBY" && r.unavailableProductIds?.[0] === "p2");
    assert.equal(saved(short).items.length, 1);
    const packed = await add(world(order(650, { status: "PACKED", vendorStatus: "PACKED" })));
    assert.ok(!packed.ok && packed.code === "TOO_LATE");
    const m = world(order(650));
    m.docs.set("admin_orders/GV-1", { fulfilment: "CANCELLED" });
    assert.ok(!(await add(m)).ok);
  });
});

describe("an order paid online", () => {
  test("is not changed until the extra is paid, then once only", async () => {
    const m = world(order(650, PAID));
    const r = await add(m);
    assert.ok(r.ok && r.duePaise === 5000); // 700 becomes 750: the item adds 100, free delivery takes 50 off
    assert.equal(saved(m).items.length, 1);
    const first = await start(m, 5000);
    const second = await start(m, 5000);
    assert.ok(first.ok && second.ok && first.payment.razorpayOrderId === second.payment.razorpayOrderId);
    const t = told();
    assert.equal((await settle(m, t.tell)).state, "APPLIED");
    assert.equal((await settle(m, t.tell)).state, "APPLIED");
    assert.deepEqual(t.log, ["items_added"]);
    assert.deepEqual([saved(m).items.length, saved(m).pricing.grandTotal], [2, 750]);
    assert.equal(m.docs.get("vendors/a/vendorInventory/p2")?.stock, 4);
    assert.equal(extraPaidPaise(saved(m)), 5000);
    // Only the first payment can go back through its own id.
    const plan = planRefund(saved(m), { orderId: "GV-1", requestId: "refund-01", reason: "x", amountPaise: capturedPaise(saved(m)) }, NOW);
    assert.ok(plan.kind === "error" && plan.refundable === 700 && plan.message.includes("pay_extra"));
  });
  test("someone else's payment is not found", async () => {
    const m = world(order(650, PAID));
    await start(m, 5000);
    assert.equal((await settle(m, told().tell, { uid: "u2" })).state, "NOT_FOUND");
  });
  for (const [what, change] of [
    ["packed meanwhile", (m: World) => m.docs.set("orders/GV-1", { ...saved(m), status: "PACKED", vendorStatus: "PACKED" })],
    ["sold out meanwhile", (m: World) => m.docs.set("vendors/a/vendorInventory/p2", { stock: 0, isAvailable: true })],
    ["at another price meanwhile", (m: World) => m.docs.set("products/p2", product(120))],
  ] as const) {
    test(`paid but ${what}: not added, and the team is told once to refund it by hand`, async () => {
      const m = world(order(650, PAID));
      await start(m, 5000);
      change(m);
      const t = told();
      assert.equal((await settle(m, t.tell)).state, "REFUND_DUE");
      assert.equal((await settle(m, t.tell)).state, "REFUND_DUE");
      assert.deepEqual(t.log, ["REFUND_BY_HAND"]);
      assert.equal(saved(m).items.length, 1);
      assert.equal(saved(m).needsReview, true);
      assert.match(String(saved(m).reviewReason), /₹50 .*pay_extra/);
    });
  }
  test("a small item that makes delivery free lowers the bill: the difference goes to GlowVai Money, nothing is paid", async () => {
    const m = world(order(690, PAID), 20);
    const r = await add(m);
    assert.ok(r.ok && r.duePaise === undefined, JSON.stringify(r));
    assert.equal(saved(m).pricing.grandTotal, 710);
    assert.equal(m.docs.get("moneyWallets/u1")?.balancePaise, 3000);
  });
});

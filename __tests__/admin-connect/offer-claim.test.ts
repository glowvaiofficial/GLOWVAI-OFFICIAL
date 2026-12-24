// Coupon limits hold when many customers check out at the same moment, and a retry after a failed payment is not refused.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { claimOfferTx, offerUsage, builtInUsedByCustomer } from "../../lib/shop/offerLookup";
import type { Offer } from "../../lib/shop/offers";

type Doc = Record<string, unknown>;
type Filter = [string, string, unknown];
const tick = () => new Promise((r) => setImmediate(r));

// Firestore in miniature. A transaction commits only when no document it read has changed since; otherwise it runs again.
// Queries are deliberately NOT tracked: only the lock document may be what keeps two checkouts apart.
function fakeStore(seed: Record<string, Doc> = {}) {
  const docs = new Map<string, Doc>(Object.entries(seed));
  const version = new Map<string, number>();
  let retries = 0;
  const run = (col: string, fs: Filter[]) =>
    [...docs].filter(([p]) => p.startsWith(`${col}/`)).map(([, d]) => d).filter((d) => fs.every(([f, op, v]) => (op === "in" ? (v as unknown[]).includes(d[f]) : d[f] === v)));
  const query = (col: string, fs: Filter[]): Doc => ({
    where: (f: string, op: string, v: unknown) => query(col, [...fs, [f, op, v]]),
    limit: () => query(col, fs),
    get: async () => { await tick(); return { docs: run(col, fs).map((d) => ({ data: () => d })) }; },
    count: () => ({ get: async () => { await tick(); const n = run(col, fs).length; return { data: () => ({ count: n }) }; } }),
  });
  const store = {
    collection: (c: string) => ({ ...query(c, []), doc: (id: string) => ({ path: `${c}/${id}` }) }),
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      for (;;) {
        const seen = new Map<string, number>();
        const writes: [string, Doc][] = [];
        const out = await fn({
          get: async (r: { path?: string; get?: () => Promise<unknown> }) => {
            assert.equal(writes.length, 0, "reads come before writes");
            if (r.get) return r.get();
            await tick();
            seen.set(r.path!, version.get(r.path!) ?? 0);
            return { data: () => docs.get(r.path!) };
          },
          set: (r: { path: string }, d: Doc) => writes.push([r.path, d]),
        });
        if ([...seen].some(([p, v]) => (version.get(p) ?? 0) !== v)) { retries++; continue; }
        for (const [p, d] of writes) { docs.set(p, d); version.set(p, (version.get(p) ?? 0) + 1); }
        return out;
      }
    },
  };
  return { store: store as never, retries: () => retries, orders: () => [...docs.keys()].filter((k) => k.startsWith("orders/")).length };
}

const offer = (over: Partial<Offer> = {}): Offer => ({ id: "o1", code: "SAVE", automatic: false, name: "Save", type: "flat", value: 50, maxDiscount: null, minSubtotal: 0, category: null, startsAt: null, endsAt: null, enabled: true, perCustomerLimit: 1, totalLimit: null, ...over });
const placed = (uid: string, over: Doc = {}): Doc => ({ userId: uid, couponCode: "SAVE", offerId: "o1", status: "PLACED", ...over });
const unpaid = { status: "PAYMENT_PENDING", payment: { method: "ONLINE", status: "PENDING" } };

function checkout(f: ReturnType<typeof fakeStore>, uid: string, orderId: string, o: Offer | null, onceCode: string | null = null) {
  const s = f.store as { runTransaction: (fn: (tx: never) => Promise<boolean>) => Promise<boolean> };
  return s.runTransaction(async (tx) => {
    const claim = await claimOfferTx(tx, f.store, { uid, orderId, now: 1, offer: o, onceCode });
    if (!claim.ok) return false;
    claim.commit();
    (tx as { set: (r: Doc, d: Doc) => void }).set({ path: `orders/${orderId}` }, placed(uid, { couponCode: onceCode ?? "SAVE" }));
    return true;
  });
}
const wins = (r: boolean[]) => r.filter(Boolean).length;

describe("claiming an offer inside the order transaction", () => {
  test("40 customers at once, 5 coupons: exactly 5 get it", async () => {
    const f = fakeStore();
    const r = await Promise.all(Array.from({ length: 40 }, (_, i) => checkout(f, `u${i}`, `g${i}`, offer({ totalLimit: 5 }))));
    assert.equal(wins(r), 5);
    assert.equal(f.orders(), 5);
    assert.ok(f.retries() > 0, "the checkouts really did collide");
  });
  test("one customer on several phones uses a once-only offer once", async () => {
    const f = fakeStore();
    assert.equal(wins(await Promise.all([1, 2, 3, 4].map((i) => checkout(f, "u1", `g${i}`, offer())))), 1);
  });
  test("FIRST is once per customer, and customers do not block each other", async () => {
    const f = fakeStore();
    assert.equal(wins(await Promise.all(["u1", "u1", "u2"].map((u, i) => checkout(f, u, `g${i}`, null, "FIRST")))), 2);
  });
  test("a cancelled order gives its use back", async () => {
    const f = fakeStore({ "orders/a": placed("u9", { status: "CANCELLED" }) });
    assert.equal(await checkout(f, "u9", "b", offer({ totalLimit: 1 })), true);
  });
  test("an order with no limited offer reads and writes nothing extra", async () => {
    const claim = await claimOfferTx(null as never, null as never, { uid: "u1", orderId: "a", now: 1, offer: null, onceCode: null });
    assert.ok(claim.ok);
    claim.commit();
  });
});

describe("the first check, before the transaction", () => {
  test("the customer's own unpaid order does not count, so a retry after a failed payment works", async () => {
    const f = fakeStore({ "orders/a": placed("u1", unpaid), "orders/b": placed("u2", unpaid), "orders/c": placed("u3") });
    assert.deepEqual(await offerUsage(f.store, offer({ totalLimit: 9 }), "u1"), { total: 2, forCustomer: 0 });
    assert.deepEqual(await offerUsage(f.store, offer({ totalLimit: 9 }), "u3"), { total: 3, forCustomer: 1 });
    assert.equal(await builtInUsedByCustomer(f.store, "SAVE", "u1"), false);
    assert.equal(await builtInUsedByCustomer(f.store, "SAVE", "u3"), true);
  });
});

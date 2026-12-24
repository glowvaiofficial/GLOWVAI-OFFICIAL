// Closing a cash order no store accepted: once only, never an accepted one, and only on a signed request.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { expireUnacceptedOrder } from "../../lib/shop/expireOrders";
import { SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "../../lib/shop/refunds";
import { POST } from "../../app/api/shop/internal/close-unaccepted/route";

type Doc = Record<string, unknown>;
const NOW = 1_800_000_000_000;
const LATE = NOW + 361_000;

// Documents by path; transactions run one after another. Dotted keys write inside the nested object.
// No userId on the order, so the customer notice (which needs a real database) is not sent.
function fakeStore(over: Doc = {}, overlay?: Doc) {
  const docs: Record<string, Doc | undefined> = {
    "orders/GV-1": { status: "PLACED", vendorId: null, payment: { method: "COD" }, createdAt: NOW, stockReservation: { platform: [{ productId: "p1", quantity: 2 }], releasedAt: null }, ...over },
    "admin_orders/GV-1": overlay,
    "products/p1": { stock: 5 },
  };
  const snap = (path: string) => ({ exists: docs[path] !== undefined, data: () => docs[path] });
  const ref = (path: string) => ({ path });
  const tx = {
    get: async (r: { path: string }) => snap(r.path),
    getAll: async (...refs: { path: string }[]) => refs.map((r) => snap(r.path)),
    update: (r: { path: string }, patch: Doc) => {
      const next = structuredClone(docs[r.path] ?? {});
      for (const [key, value] of Object.entries(patch)) {
        const [head, tail] = key.split(".");
        if (tail) (next[head] as Doc)[tail] = value;
        else next[head] = value;
      }
      docs[r.path] = next;
    },
  };
  let last: Promise<unknown> = Promise.resolve();
  const store = {
    doc: ref,
    collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
    runTransaction: (fn: (t: typeof tx) => Promise<unknown>) => (last = last.then(() => fn(tx))),
  };
  return { docs, store: store as never };
}

const PAID = { method: "ONLINE", status: "PAID", paymentId: "pay_1" };
const noRefund = async () => assert.fail("no refund may be sent");

describe("closing an unaccepted order", () => {
  test("two closes at the same moment cancel it once and give the stock back once", async () => {
    const { docs, store } = fakeStore();
    assert.deepEqual(await Promise.all([expireUnacceptedOrder(store, "GV-1", LATE), expireUnacceptedOrder(store, "GV-1", LATE)]), [true, false]);
    assert.equal(docs["orders/GV-1"]?.status, "CANCELLED");
    assert.equal(docs["products/p1"]?.stock, 7);
    assert.equal(await expireUnacceptedOrder(store, "GV-1", LATE + 1), false);
    assert.equal(docs["products/p1"]?.stock, 7);
  });

  test("an order that is early, accepted, offered again, paid online or moved by staff is left alone", async () => {
    const cases: [Doc, Doc?, number?][] = [
      [{}, undefined, NOW + 360_000],
      [{ status: "VENDOR_ACCEPTED", vendorId: "VAPP-v1" }],
      [{ offerStartedAt: LATE - 1_000 }],
      [{ dispatch: { targetVendorUid: "v1", targetUntil: LATE + 1_000 } }],
      [{ payment: { method: "ONLINE", status: "PENDING", paymentId: "pay_1" } }],
      [{ payment: { method: "ONLINE", status: "PAID" } }],
      [{ payment: PAID, refunds: [{ requestId: "admin-1", amount: 10, status: "PROCESSED" }] }],
      [{ payment: PAID }, { payment: "REFUNDED" }],
      [{ payment: PAID, subscriptionId: "s1" }],
      [{ payment: PAID, status: "VENDOR_ACCEPTED", vendorId: "VAPP-v1" }],
      [{}, { fulfilment: "PACKED" }],
    ];
    for (const [over, overlay, at] of cases) {
      const { docs, store } = fakeStore(over, overlay);
      assert.equal(await expireUnacceptedOrder(store, "GV-1", at ?? LATE, noRefund), false);
      assert.notEqual(docs["orders/GV-1"]?.status, "CANCELLED");
      assert.equal(docs["products/p1"]?.stock, 5);
    }
  });
});

describe("a paid order no store accepted", () => {
  test("is cancelled and its payment refunded once, however many closes run together", async () => {
    const { docs, store } = fakeStore({ payment: PAID, pricing: { grandTotal: 499 } });
    const sent: string[] = [];
    const refund = async (_s: unknown, orderId: string, paymentId: string) => {
      const o = docs["orders/GV-1"] as Doc;
      assert.equal(o.status, "CANCELLED", "cancelled first, so no store can accept it any more");
      assert.deepEqual(o.latePayment, { paymentId: "pay_1", at: LATE, via: "no_store", status: "REFUNDING" });
      sent.push(`${orderId}:${paymentId}`);
      return "REFUNDED" as const;
    };
    const runs = await Promise.all([1, 2, 3].map(() => expireUnacceptedOrder(store, "GV-1", LATE, refund)));
    assert.deepEqual(runs, [true, false, false]);
    assert.deepEqual(sent, ["GV-1:pay_1"]);
    assert.equal(docs["products/p1"]?.stock, 7);
  });
});

describe("the internal close route", () => {
  test("refuses a missing, wrong or old signature, and a bad order id", async () => {
    const secret = "test-secret-test-secret-test-secret-1234";
    const before = process.env.INTERNAL_API_SECRET;
    process.env.INTERNAL_API_SECRET = secret;
    try {
      const call = async (body: string, headers: Record<string, string>) => (await POST(new NextRequest("https://shop.test/api/shop/internal/close-unaccepted", { method: "POST", body, headers }))).status;
      const signed = (body: string, at: number, key = secret) => ({ [TIMESTAMP_HEADER]: String(at), [SIGNATURE_HEADER]: signInternalRequest(key, String(at), body) });
      const body = JSON.stringify({ orderId: "GV-1" });
      assert.equal(await call(body, {}), 401);
      assert.equal(await call(body, signed(body, Date.now(), "x".repeat(40))), 401);
      assert.equal(await call(body, signed(body, Date.now() - 301_000)), 401);
      assert.equal(await call(JSON.stringify({ orderId: "GV-2" }), signed(body, Date.now())), 401);
      const bad = JSON.stringify({ orderId: "a/b" });
      assert.equal(await call(bad, signed(bad, Date.now())), 400);
    } finally {
      if (before === undefined) delete process.env.INTERNAL_API_SECRET;
      else process.env.INTERNAL_API_SECRET = before;
    }
  });
});

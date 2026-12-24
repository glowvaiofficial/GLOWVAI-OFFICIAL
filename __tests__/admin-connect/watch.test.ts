// The team is told when a store or rider keeps an order waiting, and an order nobody has in stock is cancelled and refunded
// (owner decision, 25 Dec 2026). The database and the sign-in are replaced in memory; no push is sent.
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { POST as GIVE_BACK } from "../../app/api/vendor/orders/[orderId]/cancel/route";
import { POST as DECLINE } from "../../app/api/vendor/orders/[orderId]/decline/route";
import { cancelIfNobodyHasIt } from "../../lib/shop/noStock";
import { closeIncidents, noteDecline, raise, sweepIncidents } from "../../lib/shop/watch";
import { notifyOfferPool, repeatOfferRings } from "../../lib/vendor/notify";
import { runDispatch } from "../../lib/rider/dispatch/service";

type Doc = Record<string, unknown>;
const SECRET = "test-secret-test-secret-test-secret-1234";
process.env.INTERNAL_API_SECRET = SECRET;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

// Noon in India: at night an order rests until 9 am, so the hour the tests run at must not matter.
const NOON = Date.UTC(2026, 11, 25, 6, 30);
mock.timers.enable({ apis: ["Date"], now: NOON });

let docs: Record<string, Doc | undefined> = {};
let rung: string[] = []; // stores whose devices were looked up for a push

const snap = (path: string) => ({ id: path.split("/").pop()!, ref: { path }, exists: docs[path] !== undefined, data: () => docs[path], get: (k: string) => docs[path]?.[k] });
function write(path: string, patch: Doc) {
  const next = structuredClone(docs[path] ?? {});
  for (const [key, value] of Object.entries(patch)) {
    const [head, tail] = key.split(".");
    if (tail) next[head] = { ...((next[head] ?? {}) as Doc), [tail]: value };
    else next[head] = value;
  }
  docs[path] = next;
}
const ref = (path: string): Doc => ({
  path,
  get: async () => snap(path),
  set: async (v: Doc) => write(path, v),
  create: async (v: Doc) => write(path, v),
  update: async (v: Doc) => write(path, v),
  delete: async () => { delete docs[path]; },
  collection: (c: string) => col(`${path}/${c}`),
});
function col(path: string): Doc {
  const query: Doc = {
    doc: (id = "auto") => ref(`${path}/${id}`),
    get: async () => {
      const store = /^vendors\/(.+)\/pushTokens$/.exec(path)?.[1];
      if (store) rung.push(store);
      const found = ["vendorApplications", "orders", "deliveryPartners", "opsIncidents"].includes(path) ? Object.keys(docs).filter((p) => p.startsWith(`${path}/`) && docs[p]).map(snap) : [];
      return { docs: found, empty: found.length === 0, size: found.length };
    },
  };
  for (const m of ["where", "limit", "orderBy", "select"]) query[m] = () => query;
  return query;
}
const getAll = async (...refs: { path: string }[]) => refs.map((r) => snap(r.path));
const app = initializeApp({ projectId: "test" }, "shop");
const store = getFirestore(app);
Object.assign(store, {
  collection: col,
  doc: ref,
  getAll,
  batch: () => ({ update: (r: { path: string }, p: Doc) => write(r.path, p), set: (r: { path: string }, p: Doc) => write(r.path, p), delete: () => undefined, commit: async () => undefined }),
  runTransaction: async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({ get: async (r: { path: string }) => snap(r.path), getAll, update: (r: { path: string }, p: Doc) => write(r.path, p), set: (r: { path: string }, p: Doc) => write(r.path, p) }),
});
Object.assign(getAuth(app), { verifyIdToken: async (uid: string) => ({ uid, email: `${uid}@shop.test`, email_verified: true, firebase: { sign_in_provider: "password" } }) });

const orderDoc = (over: Doc = {}): Doc => ({
  orderId: "GV-1", status: "PLACED", vendorId: null, vendorUid: null, createdAt: Date.now() - 3_600_000, offerStartedAt: Date.now(),
  shippingAddress: { pincode: "500001" }, items: [{ productId: "p1", quantity: 1, unitPrice: 100 }], payment: { method: "ONLINE", status: "PAID" }, ...over,
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

beforeEach(() => {
  docs = {};
  rung = [];
  for (const uid of ["a", "b"]) {
    docs[`vendorApplications/VAPP-${uid}`] = { storeName: `Store ${uid}`, status: "APPROVED", isOnline: true, servicePincodes: ["500001"], pincode: "500001" };
    docs[`admin_vendors/VAPP-${uid}`] = { applicationStatus: "APPROVED", operationalStatus: "ACTIVE" };
    docs[`vendors/${uid}/vendorInventory/p1`] = { stock: 5, isAvailable: true };
  }
});

const incidents = () => Object.entries(docs).filter(([p, d]) => p.startsWith("opsIncidents/") && d).map(([, d]) => d as Doc);
const kinds = (status = "OPEN") => incidents().filter((d) => d.status === status).map((d) => d.kind).sort();
const PAID = { method: "ONLINE", status: "PAID", paymentId: "pay_1" };
const act = (route: typeof DECLINE, uid: string, reason: string, id = "GV-1") =>
  route(new NextRequest(`https://shop.test/api/vendor/orders/${id}/x`, { method: "POST", headers: { authorization: `Bearer ${uid}` }, body: JSON.stringify({ reason, note: "x" }) }), { params: Promise.resolve({ orderId: id }) });

describe("a store says it has no stock", () => {
  test("the order goes on to the other store, and the team hears that the stock list says otherwise", async () => {
    docs["orders/GV-1"] = orderDoc({ payment: PAID });
    assert.equal((await act(DECLINE, "a", "OUT_OF_STOCK")).status, 200);
    await settle();
    assert.equal(docs["orders/GV-1"]!.status, "PLACED");
    assert.deepEqual(kinds(), ["STORE_REFUSED_WITH_STOCK"]);
    assert.equal(incidents()[0].partyName, "Store a");
  });

  test("when it was the last one, the order is cancelled, once, and the payment goes back", async () => {
    docs["orders/GV-1"] = orderDoc({ payment: PAID });
    docs["vendors/b/vendorInventory/p1"] = { stock: 0, isAvailable: true };
    await act(DECLINE, "a", "OUT_OF_STOCK");
    await settle();
    const o = docs["orders/GV-1"]!;
    assert.equal(o.status, "CANCELLED");
    assert.equal(o.cancelledBy, "system");
    // No Razorpay keys here: the refund is flagged for the team instead of being lost.
    assert.equal((o.latePayment as Doc).via, "no_stock");
    assert.equal(o.needsReview, true);
    assert.ok(kinds().includes("CANCELLED_NO_STOCK"));
    assert.equal(await cancelIfNobodyHasIt(store, "GV-1"), false);
  });

  test("the refund is asked for with the payment of this order", async () => {
    docs["orders/GV-1"] = orderDoc({ payment: PAID, dispatch: { declinedBy: ["a", "b"], declines: ["a", "b"].map((vendorUid) => ({ vendorUid, reason: "OUT_OF_STOCK", at: Date.now() })) } });
    const sent: string[] = [];
    assert.equal(await cancelIfNobodyHasIt(store, "GV-1", Date.now(), async (_s, id, pay) => (sent.push(`${id} ${pay}`), "REFUNDED")), true);
    assert.deepEqual(sent, ["GV-1 pay_1"]);
  });

  test("a cash order is cancelled without a refund", async () => {
    docs["orders/GV-1"] = orderDoc({ payment: { method: "COD", status: "PENDING" } });
    docs["admin_vendors/VAPP-b"] = { applicationStatus: "APPROVED", operationalStatus: "SUSPENDED" };
    await act(DECLINE, "a", "ITEM_DAMAGED");
    await settle();
    assert.equal(docs["orders/GV-1"]!.status, "CANCELLED");
    assert.equal(docs["orders/GV-1"]!.latePayment, undefined);
  });

  test("another store that has it but is closed, busy or silent keeps the order", async () => {
    docs["vendorApplications/VAPP-b"]!.isOnline = false;
    docs["orders/GV-1"] = orderDoc({ payment: PAID });
    await act(DECLINE, "a", "OUT_OF_STOCK");
    await settle();
    assert.equal(docs["orders/GV-1"]!.status, "PLACED");
    docs["orders/GV-2"] = orderDoc({ orderId: "GV-2", dispatch: { declinedBy: ["b"], declines: [{ vendorUid: "b", reason: "STORE_BUSY", at: Date.now() }] } });
    await act(DECLINE, "a", "OUT_OF_STOCK", "GV-2");
    await settle();
    assert.equal(docs["orders/GV-2"]!.status, "PLACED");
  });

  test("no other reason ever ends an order", async () => {
    docs["vendors/b/vendorInventory/p1"] = { stock: 0, isAvailable: true };
    for (const reason of ["STORE_BUSY", "CLOSING_SOON", "OTHER"]) {
      docs["orders/GV-1"] = orderDoc({ payment: PAID });
      await act(DECLINE, "a", reason);
      await settle();
      assert.equal(docs["orders/GV-1"]!.status, "PLACED", reason);
    }
  });

  test("an accepted order given back for the same reason follows the same rule", async () => {
    docs["vendors/b/vendorInventory/p1"] = { stock: 0, isAvailable: true };
    docs["orders/GV-1"] = orderDoc({ status: "VENDOR_ACCEPTED", vendorId: "VAPP-a", vendorUid: "a", payment: PAID, stockReservation: { vendorUid: "a", items: [{ productId: "p1", variantId: null, quantity: 1 }] } });
    assert.equal((await act(GIVE_BACK, "a", "OUT_OF_STOCK")).status, 200);
    await settle();
    assert.equal(docs["orders/GV-1"]!.status, "CANCELLED");
  });

  test("staff who already moved the order, or a store that just took it, win", async () => {
    const said = { declinedBy: ["a", "b"], declines: ["a", "b"].map((vendorUid) => ({ vendorUid, reason: "OUT_OF_STOCK", at: 1 })) };
    docs["orders/GV-1"] = orderDoc({ dispatch: said });
    docs["admin_orders/GV-1"] = { fulfilment: "CONFIRMED" };
    assert.equal(await cancelIfNobodyHasIt(store, "GV-1"), false);
    docs["admin_orders/GV-1"] = undefined;
    docs["orders/GV-1"] = orderDoc({ dispatch: said, vendorUid: "c", vendorId: "VAPP-c" });
    assert.equal(await cancelIfNobodyHasIt(store, "GV-1"), false);
    docs["orders/GV-1"] = orderDoc({ dispatch: { ...said, targetVendorUid: "a", targetUntil: Date.now() + 60_000 } });
    assert.equal(await cancelIfNobodyHasIt(store, "GV-1"), false);
  });
});

describe("a store that does not answer", () => {
  const rings = (repeats: number) => ({ "vendorOfferRings/GV-1": { poolAt: Date.now(), stores: { a: { lastAt: Date.now() - 180_000, repeats } } } });
  const round = async (repeats: number) => {
    docs["orders/GV-1"] = orderDoc({ offerStartedAt: Date.now() - 180_000 });
    Object.assign(docs, rings(repeats));
    await repeatOfferRings(store, [{ id: "GV-1", order: docs["orders/GV-1"]! }]);
  };
  test("is reported after three missed rings, not before", async () => {
    await round(1);
    assert.deepEqual(kinds(), []);
    await round(2);
    assert.deepEqual(kinds(), ["STORE_NO_ANSWER"]);
    assert.match(String(incidents()[0].detail), /^Told 3 times in 3 min/);
    await round(3);
    assert.equal(incidents().length, 1, "one alert per order and store");
  });
  test("a store that said no and is asked again later did answer", async () => {
    docs["orders/GV-1"] = orderDoc({ offerStartedAt: Date.now() - 900_000, dispatch: { declinedBy: ["a"], declines: [{ vendorUid: "a", reason: "STORE_BUSY", at: Date.now() - 700_000 }] } });
    Object.assign(docs, rings(4));
    await repeatOfferRings(store, [{ id: "GV-1", order: docs["orders/GV-1"]! }]);
    assert.equal(((docs["vendorOfferRings/GV-1"]!.stores as Doc).a as Doc).repeats, 5, "it is rung");
    assert.deepEqual(kinds(), []);
  });
  test("a store with no phone, and an area with no open store, are reported at once", async () => {
    docs["orders/GV-1"] = orderDoc();
    await notifyOfferPool(store, "GV-1", "500001");
    assert.deepEqual(kinds(), ["STORE_UNREACHABLE", "STORE_UNREACHABLE"]);
    for (const uid of ["a", "b"]) docs[`vendorApplications/VAPP-${uid}`]!.isOnline = false;
    docs["orders/GV-2"] = orderDoc({ orderId: "GV-2" });
    await notifyOfferPool(store, "GV-2", "500001");
    const free = incidents().find((d) => d.kind === "NO_STORE_FREE")!;
    assert.match(String(free.detail), /2 switched off/);
  });
  test("the alert closes when the order is taken", async () => {
    await round(2);
    assert.equal(await closeIncidents(store, "GV-1"), 0);
    write("orders/GV-1", { status: "VENDOR_ACCEPTED", vendorUid: "a", vendorId: "VAPP-a" });
    assert.equal(await sweepIncidents(store), 1);
    assert.deepEqual(kinds(), []);
  });
});

describe("telling the owner", () => {
  const it = (orderId: string) => ({ kind: "STORE_NO_ANSWER" as const, side: "STORE" as const, orderId, partyId: "a", partyName: "Store a", detail: "d" });
  test("one push for one silent store, however many orders wait for it, and again later", async () => {
    docs["admin_config/opsAlerts"] = { uids: ["owner-uid-1"] };
    const sent: string[] = [];
    const push = async (uid: string, t: { title: string; body: string }) => (sent.push(`${uid} ${t.body}`), 1);
    const now = Date.now();
    await raise(store, it("GV-1"), now, push);
    await raise(store, it("GV-1"), now + 1000, push);
    await raise(store, it("GV-2"), now + 2000, push);
    assert.deepEqual(sent, ["owner-uid-1 Store a, GV-1: d"]);
    assert.equal(incidents().length, 2);
    await raise(store, it("GV-3"), now + 11 * 60_000, push);
    assert.equal(sent.length, 2);
  });
  test("an alert staff closed stays closed for half an hour", async () => {
    const now = Date.now();
    await raise(store, it("GV-1"), now);
    write("opsIncidents/GV-1__STORE_NO_ANSWER__a", { status: "CLOSED", closedAt: now, closedBy: "staff" });
    await raise(store, it("GV-1"), now + 60_000);
    assert.deepEqual(kinds(), []);
    await raise(store, it("GV-1"), now + 31 * 60_000);
    assert.deepEqual(kinds(), ["STORE_NO_ANSWER"]);
  });
  test("a store or rider that says no three times in a day", async () => {
    const who = { side: "RIDER" as const, partyId: "r1", partyName: "Rider" };
    const now = Date.now();
    await noteDecline(store, who, "GV-1", "TOO_FAR", now - 25 * 3_600_000);
    for (const n of [1, 2]) await noteDecline(store, who, `GV-${n}`, "TOO_FAR", now);
    assert.deepEqual(kinds(), []);
    await noteDecline(store, who, "GV-3", "TOO_FAR", now);
    assert.deepEqual(kinds(), ["RIDER_KEEPS_DECLINING"]);
  });
});

test("a packed order with no rider on duty is reported at once", async () => {
  const id = "GV-261225-ABC123";
  docs[`orders/${id}`] = orderDoc({ orderId: id, status: "PACKED", vendorUid: "a", vendorId: "VAPP-a", vendorPackedAt: Date.now() });
  await runDispatch(id);
  assert.deepEqual(kinds(), ["NO_RIDER"]);
  assert.equal(incidents()[0].detail, "No rider is on duty.");
  write(`orders/${id}`, { deliveryPartnerId: "r1" });
  assert.equal(await closeIncidents(store, id), 1);
});

// Offering a waiting order again: after staff re-offered it (the signed ring-offer route) and after a store gave it back.
// The database and the sign-in are replaced in memory; no push is sent (there are no Firebase credentials here).
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "../../lib/shop/refunds";
import { offerBlock } from "../../lib/vendor/orders";
import { ringOffer, type RingDeps } from "../../app/api/shop/internal/ring-offer/ringOffer";
import { POST as RING } from "../../app/api/shop/internal/ring-offer/route";
import { POST as GIVE_BACK } from "../../app/api/vendor/orders/[orderId]/cancel/route";
import { POST as DECLINE } from "../../app/api/vendor/orders/[orderId]/decline/route";
import { notifyVendorOfferRetry } from "../../lib/vendor/notify";
import { sweepWaitingOrders } from "../../lib/shop/waitingOrders";
import { declineOffer, ridersStillNeeded } from "../../lib/rider/dispatch/service";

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
    const parts = key.split(".");
    let at = next;
    for (const part of parts.slice(0, -1)) at = at[part] = { ...((at[part] ?? {}) as Doc) };
    at[parts[parts.length - 1]] = value;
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
      const found = ["vendorApplications", "orders", "deliveryPartners"].includes(path) ? Object.keys(docs).filter((p) => p.startsWith(`${path}/`) && docs[p]).map(snap) : [];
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

describe("a store gives an accepted order back", () => {
  const giveBack = async () =>
    GIVE_BACK(new NextRequest("https://shop.test/api/vendor/orders/GV-1/cancel", { method: "POST", headers: { authorization: "Bearer a" }, body: JSON.stringify({ reason: "OTHER", note: "Item is damaged" }) }), { params: Promise.resolve({ orderId: "GV-1" }) });

  test("the offer starts again now, for the other stores only, even when staff had sent it to this store alone", async () => {
    docs["orders/GV-1"] = orderDoc({
      status: "VENDOR_ACCEPTED", vendorId: "VAPP-a", vendorUid: "a", offerStartedAt: Date.now() - 1_800_000,
      stockReservation: { vendorUid: "a", items: [{ productId: "p1", variantId: null, quantity: 1 }] },
      dispatch: { targetVendorUid: "a", targetUntil: Date.now() + 600_000 },
    });
    docs["vendorOfferRings/GV-1"] = { stores: { b: { lastAt: 1, repeats: 5 } } };
    const from = Date.now();
    assert.equal((await giveBack()).status, 200);
    await settle();
    const order = docs["orders/GV-1"]!;
    assert.equal(order.status, "PLACED");
    assert.ok(Number(order.offerStartedAt) >= from);
    assert.equal(docs["vendors/a/vendorInventory/p1"]?.stock, 6);
    assert.deepEqual(rung, ["b"]);
    assert.equal(docs["vendorOfferRings/GV-1"]?.stores, undefined, "the rings of the earlier offer are forgotten");
    const vendor = (uid: string) => ({ uid, canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null }) as never;
    assert.equal(offerBlock(order, vendor("b"), Date.now()), null);
    assert.equal(offerBlock(order, vendor("a"), Date.now()), "DECLINED");
  });

  test("a refused give-back rings nobody and leaves the clock alone", async () => {
    docs["orders/GV-1"] = orderDoc({ status: "READY_FOR_PICKUP", vendorId: "VAPP-a", vendorUid: "a", offerStartedAt: 5 });
    assert.equal((await giveBack()).status, 409);
    await settle();
    assert.equal(docs["orders/GV-1"]?.offerStartedAt, 5);
    assert.deepEqual(rung, []);
  });
});

describe("a store declines", () => {
  const decline = async () =>
    DECLINE(new NextRequest("https://shop.test/api/vendor/orders/GV-1/decline", { method: "POST", headers: { authorization: "Bearer a" }, body: JSON.stringify({ reason: "OTHER", note: "Closing early" }) }), { params: Promise.resolve({ orderId: "GV-1" }) });

  test("an order staff sent to it alone opens to the other stores, once", async () => {
    docs["orders/GV-1"] = orderDoc({ offerStartedAt: Date.now() - 600_000, dispatch: { targetVendorUid: "a", targetUntil: Date.now() + 300_000 } });
    const from = Date.now();
    assert.equal((await decline()).status, 200);
    await settle();
    const started = Number(docs["orders/GV-1"]!.offerStartedAt);
    assert.ok(started >= from);
    assert.deepEqual(rung, ["b"]);
    const b = { uid: "b", canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null } as never;
    assert.equal(offerBlock(docs["orders/GV-1"]!, b, Date.now()), null);
    assert.equal((await decline()).status, 200);
    await settle();
    assert.equal(docs["orders/GV-1"]!.offerStartedAt, started);
    assert.deepEqual(rung, ["b"]);
  });

  test("an ordinary decline leaves the clock alone and rings nobody", async () => {
    const started = Date.now() - 60_000;
    docs["orders/GV-1"] = orderDoc({ offerStartedAt: started });
    assert.equal((await decline()).status, 200);
    await settle();
    assert.equal(docs["orders/GV-1"]!.offerStartedAt, started);
    assert.deepEqual(rung, []);
  });
});

describe("a failed push tried again later", () => {
  test("reaches only a store that may still take the order", async () => {
    docs["orders/GV-1"] = orderDoc({ dispatch: { targetVendorUid: "a", targetUntil: Date.now() + 600_000 } });
    await notifyVendorOfferRetry("b", "GV-1");
    assert.deepEqual(rung, []);
    await notifyVendorOfferRetry("a", "GV-1");
    assert.deepEqual(rung, ["a"]);
    write("orders/GV-1", { status: "VENDOR_ACCEPTED", vendorUid: "b", vendorId: "VAPP-b" });
    await notifyVendorOfferRetry("a", "GV-1");
    assert.deepEqual(rung, ["a"]);
  });
});

describe("the ring-offer route", () => {
  const signed = (body: string, at = Date.now(), key = SECRET) => ({ [TIMESTAMP_HEADER]: String(at), [SIGNATURE_HEADER]: signInternalRequest(key, String(at), body) });
  const call = (body: string, headers: Record<string, string>) => RING(new NextRequest("https://shop.test/api/shop/internal/ring-offer", { method: "POST", body, headers }));
  const BODY = JSON.stringify({ orderId: "GV-1" });

  test("rings every store that may take the order, again after an earlier offer, and leaves the order as it was", async () => {
    docs["orders/GV-1"] = orderDoc({ dispatch: { declinedBy: ["b"] } });
    docs["vendorOfferRings/GV-1"] = { stores: { a: { lastAt: Date.now(), repeats: 5 } } };
    const before = structuredClone(docs["orders/GV-1"]);
    const res = await call(BODY, signed(BODY));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    await settle();
    assert.deepEqual(rung, ["a"]);
    assert.deepEqual(docs["vendorOfferRings/GV-1"]?.stores, {});
    assert.deepEqual(docs["orders/GV-1"], before);
  });

  test("the same call sent again rings nobody; a new re-offer rings again", async () => {
    docs["orders/GV-1"] = orderDoc({ dispatch: { declinedBy: ["b"] } });
    const headers = signed(BODY);
    for (let i = 0; i < 3; i++) assert.equal((await call(BODY, headers)).status, 200);
    await settle();
    assert.deepEqual(rung, ["a"]);
    write("orders/GV-1", { offerStartedAt: Number(docs["orders/GV-1"]!.offerStartedAt) + 1 });
    await call(BODY, headers);
    await settle();
    assert.deepEqual(rung, ["a", "a"]);
  });

  test("refuses a missing, wrong or old signature and a bad order id, and rings nobody", async () => {
    docs["orders/GV-1"] = orderDoc();
    assert.equal((await call(BODY, {})).status, 401);
    assert.equal((await call(BODY, signed(BODY, Date.now(), "x".repeat(40)))).status, 401);
    assert.equal((await call(BODY, signed(BODY, Date.now() - 301_000))).status, 401);
    for (const bad of ["null", "{}", '{"orderId":"a/b"}', "nope"]) assert.equal((await call(bad, signed(bad))).status, 400);
    await settle();
    assert.deepEqual(rung, []);
  });
});

describe("who is rung", () => {
  function deps(over: Partial<RingDeps> = {}) {
    const calls: string[] = [];
    const d: RingDeps = {
      canTake: async () => true,
      ringStore: async (uid) => calls.push(`store ${uid}`),
      ringPool: async (_s, id, pin) => calls.push(`pool ${id} ${pin}`),
      repeat: async () => calls.push("repeat"),
      wait: async () => undefined,
      ...over,
    };
    return { calls, d };
  }
  const targeted = (until: number) => orderDoc({ dispatch: { targetVendorUid: "a", targetUntil: until } });

  test("only the store staff chose, until it answers", async () => {
    docs["orders/GV-1"] = targeted(Date.now() + 600_000);
    let rounds = 0;
    const { calls, d } = deps({ wait: async () => { if (++rounds === 3) write("orders/GV-1", { status: "VENDOR_ACCEPTED" }); } });
    await ringOffer(store, "GV-1", d);
    assert.deepEqual(calls, ["store a", "repeat", "repeat"]);
  });
  test("nobody when the chosen store cannot take it", async () => {
    docs["orders/GV-1"] = targeted(Date.now() + 600_000);
    const { calls, d } = deps({ canTake: async () => false });
    await ringOffer(store, "GV-1", d);
    assert.deepEqual(calls, []);
  });
  test("every store once the choice has run out", async () => {
    docs["orders/GV-1"] = targeted(Date.now() - 1);
    const { calls, d } = deps();
    await ringOffer(store, "GV-1", d);
    assert.deepEqual(calls, ["pool GV-1 500001"]);
  });
  test("nobody for an order that is taken, cancelled or missing", async () => {
    const { calls, d } = deps();
    for (const o of [orderDoc({ vendorUid: "a", vendorId: "VAPP-a" }), orderDoc({ status: "CANCELLED" }), undefined]) {
      docs["orders/GV-1"] = o;
      await ringOffer(store, "GV-1", d);
    }
    assert.deepEqual(calls, []);
  });
});

describe("nobody has accepted for hours", () => {
  const HOUR = 3_600_000;
  const waiting = (over: Doc = {}) => orderDoc({ createdAt: NOON - 3 * HOUR, offerStartedAt: NOON - 3 * HOUR, ...over });
  let later = 0;
  // The sweep runs at most every 30 s per server.
  const sweep = () => sweepWaitingOrders(store, Date.now() + (later += 60_000));

  test("the only store is rung again, however often it was rung before", async () => {
    docs["orders/GV-1"] = waiting();
    docs["vendorApplications/VAPP-b"]!.isOnline = false;
    docs["vendorOfferRings/GV-1"] = { poolAt: NOON - 60_000, stores: { a: { lastAt: NOON - 121_000, repeats: 80 } } };
    assert.equal(await sweep(), 1);
    assert.deepEqual(rung, ["a"]);
    assert.equal(((docs["vendorOfferRings/GV-1"]!.stores as Doc).a as Doc).repeats, 81);
    await sweep();
    assert.deepEqual(rung, ["a"], "not again before two minutes have passed");
    assert.equal(docs["orders/GV-1"]!.status, "PLACED", "the system never cancels it");
  });

  test("a store that opens later is asked too", async () => {
    docs["orders/GV-1"] = waiting();
    docs["vendorOfferRings/GV-1"] = { poolAt: NOON - 301_000, stores: { a: { lastAt: NOON - 10_000, repeats: 9 } } };
    await sweep();
    assert.deepEqual(rung, ["b"]);
    assert.equal(docs["vendorOfferRings/GV-1"]!.poolAt, NOON);
  });

  test("a cancelled or accepted order rings nobody", async () => {
    docs["orders/GV-1"] = waiting({ status: "CANCELLED" });
    docs["orders/GV-2"] = waiting({ vendorId: "VAPP-a", vendorUid: "a" });
    assert.equal(await sweep(), 0);
    assert.deepEqual(rung, []);
  });

  test("the only rider is asked again after many rounds, also when they declined a while ago", async () => {
    docs["deliveryPartners/r1"] = { name: "R", active: true, online: true, source: "team", servicePincodes: [], lastSeenAt: NOON };
    const rider = { wave: 3, waveStartedAt: 1, waveEndsAt: NOON - HOUR, offeredTo: ["r1"], declinedBy: ["r1"], declinedAt: NOON - HOUR, exhausted: true, exhaustedAt: NOON - 121_000, reoffers: 40 };
    docs["orders/GV-261225-ABC123"] = waiting({ status: "PACKED", vendorId: "VAPP-a", vendorUid: "a", dispatch: { rider } });
    assert.equal(await ridersStillNeeded(), true);
    const after = (docs["orders/GV-261225-ABC123"]!.dispatch as Doc).rider as Doc;
    assert.equal(after.reoffers, 41);
    assert.equal(after.exhausted, false);
    assert.deepEqual(after.declinedBy, []);
    assert.equal(after.waveEndsAt, NOON + 120_000); // the accept time of the delivery rules: 2 minutes
    docs["orders/GV-261225-ABC123"]!.deliveryPartnerId = "r1";
    assert.equal(await ridersStillNeeded(), false);
  });

  test("the only rider declines: it comes back after a minute and cannot be declined a second time", async () => {
    const id = "GV-261225-ABC124";
    const me = { id: "r1", name: "R" } as Parameters<typeof declineOffer>[0];
    const state = () => (docs[`orders/${id}`]!.dispatch as Doc).rider as Doc;
    docs["deliveryPartners/r1"] = { name: "R", active: true, online: true, source: "team", servicePincodes: [], lastSeenAt: NOON };
    const rider = { wave: 1, waveStartedAt: NOON, waveEndsAt: NOON + 45_000, offeredTo: ["r1"], declinedBy: [], exhausted: false };
    docs[`orders/${id}`] = waiting({ status: "PACKED", vendorId: "VAPP-a", vendorUid: "a", dispatch: { rider } });
    // The follow-up rounds wait on a timer that never fires here: the test moves the clock itself.
    const timer = mock.method(globalThis, "setTimeout", () => 0);
    await declineOffer(me, id, "OTHER");
    assert.deepEqual(state().declinedBy, ["r1"]);
    assert.equal(state().exhausted, true);
    try {
      mock.timers.setTime(NOON + 61_000);
      assert.equal(await ridersStillNeeded(Date.now()), true);
      assert.equal(state().exhausted, false);
      assert.deepEqual(state().declinedBy, []);
      await assert.rejects(declineOffer(me, id, "OTHER"), { code: "DECLINE_USED" });
      assert.deepEqual(state().refusedBy, ["r1"]);
    } finally {
      timer.mock.restore();
      mock.timers.setTime(NOON);
    }
  });
});

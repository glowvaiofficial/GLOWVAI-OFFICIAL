// After staff cancel an order in the admin console: the signed route tells the customer, the store and the rider, once.
// The database is replaced in memory; no push is sent (there are no Firebase credentials here).
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "../../lib/shop/refunds";
import { offeredAtOf } from "../../app/api/shop/internal/ring-offer/ringOffer";
import { POST } from "../../app/api/shop/internal/order-cancelled/route";
import { shouldAnnounce } from "../../lib/shop/staffCancel";
import { RIDER_TEXT, STORE_TEXT } from "../../lib/shop/roleNotify";

type Doc = Record<string, unknown>;
const SECRET = "test-secret-test-secret-test-secret-1234";
process.env.INTERNAL_API_SECRET = SECRET;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

let docs: Record<string, Doc | undefined> = {};
let told: string[] = []; // whose devices were looked up for a push

const snap = (path: string) => ({ id: path.split("/").pop()!, ref: ref(path), exists: docs[path] !== undefined, data: () => docs[path], get: (k: string) => docs[path]?.[k] });
const write = (path: string, patch: Doc) => { docs[path] = { ...(docs[path] ?? {}), ...patch }; };
function ref(path: string): Doc {
  return {
    path, id: path.split("/").pop()!,
    get: async () => snap(path), set: async (v: Doc) => write(path, v), update: async (v: Doc) => write(path, v), delete: async () => { delete docs[path]; },
    create: async (v: Doc) => { if (docs[path]) throw Object.assign(new Error("exists"), { code: 6 }); write(path, v); },
    collection: (c: string) => col(`${path}/${c}`),
  };
}
function col(path: string): Doc {
  const query: Doc = {
    doc: (id = `auto${Object.keys(docs).length}`) => ref(`${path}/${id}`),
    add: async (v: Doc) => { const r = ref(`${path}/auto${Object.keys(docs).length}`); write(r.path as string, v); return r; },
    get: async () => {
      const who = /^(vendors|deliveryPartners)\/(.+)\/pushTokens$/.exec(path);
      if (who) told.push(`${who[1]}/${who[2]}`);
      return { docs: [], empty: true, size: 0 };
    },
  };
  for (const m of ["where", "limit", "orderBy", "select", "offset"]) query[m] = () => query;
  return query;
}
const tx = {
  get: async (r: { path?: string; get?: () => unknown }) => (r.path ? snap(r.path) : r.get!()), getAll: async (...r: { path: string }[]) => r.map((x) => snap(x.path)),
  update: (r: { path: string }, p: Doc) => write(r.path, p), set: (r: { path: string }, p: Doc) => write(r.path, p), create: (r: { path: string }, p: Doc) => write(r.path, p), delete: () => undefined,
};
const store = getFirestore(initializeApp({ projectId: "test" }, "shop"));
Object.assign(store, { collection: col, doc: ref, getAll: tx.getAll, runTransaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx), batch: () => ({ ...tx, commit: async () => undefined }) });

const BODY = JSON.stringify({ orderId: "GV-1" });
const signed = (body: string, at = Date.now(), key = SECRET) => ({ [TIMESTAMP_HEADER]: String(at), [SIGNATURE_HEADER]: signInternalRequest(key, String(at), body) });
const call = (body: string, headers: Record<string, string>) => POST(new NextRequest("https://shop.test/api/shop/internal/order-cancelled", { method: "POST", body, headers }));
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const cancelled = (over: Doc = {}): Doc => ({ orderId: "GV-1", userId: "customer0000000000000001", status: "CANCELLED", cancelledBy: "glowvai", vendorUid: "a", deliveryPartnerId: "MP-1", createdAt: 1, ...over });

beforeEach(() => { docs = {}; told = []; });

describe("the order-cancelled route", () => {
  test("tells the store and the rider, writes the customer's inbox, and does it once", async () => {
    docs["orders/GV-1"] = cancelled();
    for (let i = 0; i < 3; i++) { assert.equal((await call(BODY, signed(BODY))).status, 200); await settle(); }
    assert.deepEqual(told.sort(), ["deliveryPartners/MP-1", "vendors/a"]);
    assert.equal(Object.keys(docs).filter((p) => p.startsWith("users/customer0000000000000001/notifications/")).length, 1);
    assert.ok(docs["orders/GV-1"]!.staffCancelNotifiedAt);
    assert.equal(docs["orders/GV-1"]!.status, "CANCELLED");
  });

  test("leaves an order alone that staff did not cancel", async () => {
    for (const order of [cancelled({ status: "PACKED" }), cancelled({ cancelledBy: "customer" }), cancelled({ cancelledBy: "system" })]) {
      docs["orders/GV-1"] = order;
      assert.equal((await call(BODY, signed(BODY))).status, 200);
      await settle();
      assert.equal(docs["orders/GV-1"]!.staffCancelNotifiedAt, undefined);
    }
    assert.deepEqual(told, []);
    assert.equal(shouldAnnounce(null), false);
    assert.equal(shouldAnnounce(cancelled({ cancelledBy: "GLOWVAI_STAFF" })), true);
  });

  test("refuses a missing, wrong or old signature and a bad order id", async () => {
    docs["orders/GV-1"] = cancelled();
    assert.equal((await call(BODY, {})).status, 401);
    assert.equal((await call(BODY, signed(BODY, Date.now(), "x".repeat(40)))).status, 401);
    assert.equal((await call(BODY, signed(BODY, Date.now() - 301_000))).status, 401);
    for (const bad of ["null", "{}", '{"orderId":"a/b"}', "nope"]) assert.equal((await call(bad, signed(bad))).status, 400);
    await settle();
    assert.deepEqual(told, []);
  });
});

test("the store is not told that the customer cancelled when GlowVai did", () => {
  assert.doesNotMatch(STORE_TEXT.staff_cancelled.body, /customer/i);
  assert.match(STORE_TEXT.returned.title, /returned/i);
  assert.match(RIDER_TEXT.returned.body, /back to the store/);
});

test("every staff re-offer counts as a new offer, though the first offer keeps its start time", () => {
  assert.equal(offeredAtOf({ offerStartedAt: 100 }), 100);
  assert.equal(offeredAtOf({ offerStartedAt: 100, dispatch: { reofferedAt: 250 } }), 250);
  assert.equal(offeredAtOf({ offerStartedAt: 300, dispatch: { reofferedAt: 250 } }), 300);
});

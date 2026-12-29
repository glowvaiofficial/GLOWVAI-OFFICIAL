// Staff fix a live order from the admin console: take it back from a silent store, and correct where it is delivered.
// The database is replaced in memory; no push is sent.
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "../../lib/shop/refunds";
import { parseAddressFix } from "../../lib/shop/staffFix";
import { POST as TAKE_BACK } from "../../app/api/shop/internal/order-take-back/route";
import { POST as RESULT } from "../../app/api/shop/internal/delivery-result/route";
import { POST as ADDRESS } from "../../app/api/shop/internal/order-address/route";

type Doc = Record<string, unknown>;
const SECRET = "test-secret-test-secret-test-secret-1234";
process.env.INTERNAL_API_SECRET = SECRET;
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

let docs: Record<string, Doc | undefined> = {};
let told: string[] = [];
const snap = (path: string) => ({ id: path.split("/").pop()!, ref: ref(path), exists: docs[path] !== undefined, data: () => docs[path], get: (k: string) => docs[path]?.[k] });
function write(path: string, patch: Doc) {
  const next = structuredClone(docs[path] ?? {});
  for (const [key, value] of Object.entries(patch)) {
    const [head, tail] = key.split(".");
    if (tail) next[head] = { ...((next[head] ?? {}) as Doc), [tail]: value };
    else if (value && typeof value === "object" && value.constructor.name === "DeleteTransform") delete next[head];
    else next[head] = value;
  }
  docs[path] = next;
}
function ref(path: string): Doc {
  return {
    path, id: path.split("/").pop()!,
    get: async () => snap(path), set: async (v: Doc) => write(path, v), update: async (v: Doc) => write(path, v), create: async (v: Doc) => write(path, v), delete: async () => { delete docs[path]; },
    collection: (c: string) => col(`${path}/${c}`),
  };
}
function col(path: string): Doc {
  const query: Doc = {
    doc: (id = `auto${Object.keys(docs).length}`) => ref(`${path}/${id}`),
    get: async () => {
      const who = /^(vendors|deliveryPartners)\/(.+)\/pushTokens$/.exec(path);
      if (who) told.push(`${who[1]}/${who[2]}`);
      return { docs: [], empty: true, size: 0 };
    },
  };
  for (const m of ["where", "limit", "orderBy", "select", "offset"]) query[m] = () => query;
  return query;
}
type P = { path: string };
const tx = {
  get: async (r: P) => snap(r.path), getAll: async (...r: P[]) => r.map((x) => snap(x.path)),
  update: (r: P, p: Doc) => write(r.path, p), set: (r: P, p: Doc) => write(r.path, p), create: (r: P, p: Doc) => write(r.path, p), delete: (r: P) => { delete docs[r.path]; },
};
const store = getFirestore(initializeApp({ projectId: "test" }, "shop"));
Object.assign(store, { collection: col, doc: ref, getAll: tx.getAll, runTransaction: async (fn: (t: unknown) => Promise<unknown>) => fn(tx), batch: () => ({ ...tx, commit: async () => undefined }) });

const call = async (route: typeof TAKE_BACK, body: Doc, key = SECRET) => {
  const raw = JSON.stringify(body);
  const at = String(Date.now());
  const res = await route(new NextRequest("https://shop.test/api/shop/internal/x", { method: "POST", body: raw, headers: { [TIMESTAMP_HEADER]: at, [SIGNATURE_HEADER]: signInternalRequest(key, at, raw) } }));
  return { status: res.status, body: (await res.json()) as Doc };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const order = (over: Doc = {}): Doc => ({
  orderId: "GV-1", status: "READY_FOR_PICKUP", vendorId: "a", vendorUid: "a", deliveryPartnerId: "MP-1", customerPhone: "9000000001", customerName: "Old Name", customerLocation: { lat: 1, lng: 2 },
  shippingAddress: { pincode: "500001", streetAddress: "1 Old Street, Hyderabad", fullAddress: "1 Old Street, Hyderabad", phoneNumber: "9000000001" },
  stockReservation: { vendorUid: "a", items: [{ productId: "p1", quantity: 2 }] }, pickup: { codeHash: "ff", vendorUid: "a" }, payment: { method: "COD" }, events: [], ...over,
});
const now = () => docs["orders/GV-1"] as Doc;

beforeEach(() => {
  docs = { "orders/GV-1": order(), "vendors/a/vendorInventory/p1": { stock: 3 }, "vendors/a/pickupCodes/GV-1": { code: "1234" } };
  told = [];
});

describe("taking an order back from a store", () => {
  test("the order waits for a store again, stock goes back, the old code dies, and the store and rider are told", async () => {
    docs["admin_orders/GV-1"] = { fulfilment: "READY_FOR_PICKUP", internalNotes: ["keep"] };
    const res = await call(TAKE_BACK, { orderId: "GV-1", reason: "Store not answering" });
    assert.equal(res.status, 200);
    await settle();
    assert.equal(now().status, "PLACED");
    assert.equal(now().vendorUid, null);
    assert.equal(now().deliveryPartnerId, null);
    assert.equal((now().pickup as Doc).codeHash, null);
    assert.deepEqual((now().dispatch as Doc).declinedBy, ["a"]);
    assert.equal(docs["vendors/a/vendorInventory/p1"]!.stock, 5);
    assert.equal(docs["vendors/a/pickupCodes/GV-1"], undefined);
    assert.deepEqual(docs["admin_orders/GV-1"], { internalNotes: ["keep"] });
    assert.ok(told.includes("vendors/a") && told.includes("deliveryPartners/MP-1"));
    // A second press changes nothing: stock is not added twice.
    assert.equal((await call(TAKE_BACK, { orderId: "GV-1", reason: "Store not answering" })).status, 409);
    assert.equal(docs["vendors/a/vendorInventory/p1"]!.stock, 5);
  });

  test("refused once the rider has it, when it ended, without a reason, and without the right signature", async () => {
    for (const status of ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "DELIVERY_FAILED"]) {
      docs["orders/GV-1"] = order({ status });
      assert.equal((await call(TAKE_BACK, { orderId: "GV-1", reason: "test reason" })).status, 409, status);
      assert.equal(now().status, status);
    }
    docs["orders/GV-1"] = order();
    assert.equal((await call(TAKE_BACK, { orderId: "GV-1", reason: "" })).status, 400);
    assert.equal((await call(TAKE_BACK, { orderId: "GV-1", reason: "test reason" }, "x".repeat(40))).status, 401);
    assert.equal(now().status, "READY_FOR_PICKUP");
  });
});

describe("correcting the delivery details", () => {
  test("changes only what was typed, tells the rider, and writes no address or phone in the history", async () => {
    const res = await call(ADDRESS, { orderId: "GV-1", streetAddress: "22 New Street, Hyderabad 500001", phoneNumber: "+91 90000 00002", clearPin: true });
    assert.equal(res.status, 200);
    await settle();
    const a = now().shippingAddress as Doc;
    assert.equal(a.fullAddress, "22 New Street, Hyderabad 500001");
    assert.equal(a.pincode, "500001");
    assert.equal(a.phoneNumber, "9000000002");
    assert.equal(now().customerPhone, "9000000002");
    assert.equal(now().customerName, "Old Name");
    assert.equal(now().customerLocation, null);
    assert.deepEqual(told, ["deliveryPartners/MP-1"]);
    assert.doesNotMatch(JSON.stringify([now().events, res.body]), /New Street|9000000002/);
  });

  test("another pincode, an ended order and empty or wrong input are refused", async () => {
    assert.equal((await call(ADDRESS, { orderId: "GV-1", streetAddress: "22 New Street, Mumbai 400001" })).status, 409);
    docs["orders/GV-1"] = order({ status: "DELIVERED" });
    assert.equal((await call(ADDRESS, { orderId: "GV-1", landmark: "Near the temple" })).status, 409);
    for (const bad of [{}, { streetAddress: "short" }, { phoneNumber: "12345" }, { landmark: "<b>x</b>" }]) assert.equal(parseAddressFix(bad).ok, false);
  });
});

describe("staff record how a delivery ended", () => {
  const cur = () => docs["orders/GV-261229-AB12CD"] as Doc;
  const out = (over: Doc = {}) => order({ status: "OUT_FOR_DELIVERY", deliveryPartnerName: "Ravi", pricing: { grandTotal: 300 }, riderEarning: 30, payment: { method: "ONLINE", status: "PAID" }, ...over });

  test("delivered: the rider is paid once, the open exception closes, the code dies and an old overlay step goes", async () => {
    docs["orders/GV-261229-AB12CD"] = out({ deliveryException: { status: "OPEN", reason: "CUSTOMER_NO_CODE" } });
    docs["riderDeliveryCodes/GV-261229-AB12CD"] = { sealed: "x" };
    docs["admin_orders/GV-261229-AB12CD"] = { fulfilment: "FAILED", internalNotes: ["keep"] };
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "DELIVERED", note: "Customer confirmed on call", actor: "Asha" })).status, 200);
    await settle();
    assert.equal(cur().status, "DELIVERED");
    assert.ok(Number(cur().deliveredAt) > 0);
    assert.equal((cur().deliveryException as Doc).status, "RESOLVED");
    assert.equal(docs["riderDeliveryCodes/GV-261229-AB12CD"], undefined);
    assert.equal(docs["riderEarnings/GV-261229-AB12CD"]!.partnerId, "MP-1");
    assert.equal(docs["riderEarnings/GV-261229-AB12CD"]!.settled, false);
    assert.deepEqual(docs["admin_orders/GV-261229-AB12CD"], { internalNotes: ["keep"] });
    docs["riderEarnings/GV-261229-AB12CD"]!.settled = true;
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "DELIVERED", note: "again" })).status, 409);
    assert.equal(docs["riderEarnings/GV-261229-AB12CD"]!.settled, true);
  });

  test("cash on delivery: refused until the cash is recorded; with the cash box the rider owes it", async () => {
    docs["orders/GV-261229-AB12CD"] = out({ payment: { method: "COD" } });
    const no = await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "DELIVERED", note: "Customer confirmed" });
    assert.equal(no.status, 409);
    assert.equal(no.body.code, "PAYMENT_PENDING");
    assert.equal(cur().status, "OUT_FOR_DELIVERY");
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "DELIVERED", note: "Customer confirmed", cashTaken: true, actor: "Asha" })).status, 200);
    assert.equal(cur().status, "DELIVERED");
    assert.equal(docs["riderCollections/GV-261229-AB12CD"]!.amount, 300);
    assert.equal(docs["riderCollections/GV-261229-AB12CD"]!.partnerId, "MP-1");
  });

  test("failed: it waits for the team with the reason, also after a code problem, and nobody is paid", async () => {
    docs["orders/GV-261229-AB12CD"] = out({ deliveryException: { status: "OPEN", reason: "CODE_NOT_WORKING" } });
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "FAILED", note: "Rider phone is off", actor: "Asha" })).status, 200);
    const ex = cur().deliveryException as Doc;
    assert.equal(cur().status, "DELIVERY_FAILED");
    assert.deepEqual([ex.status, ex.kind, ex.note], ["OPEN", "FAILED_DELIVERY", "Rider phone is off"]);
    assert.equal(docs["riderEarnings/GV-261229-AB12CD"], undefined);
  });

  test("refused when not out for delivery, cancelled, without a note, with a wrong outcome or signature", async () => {
    for (const status of ["PACKED", "DELIVERY_FAILED", "CANCELLED"]) {
      docs["orders/GV-261229-AB12CD"] = out({ status });
      assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "DELIVERED", note: "test note" })).status, 409, status);
    }
    docs["orders/GV-261229-AB12CD"] = out();
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "FAILED", note: "" })).status, 400);
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "LOST", note: "test note" })).status, 400);
    assert.equal((await call(RESULT, { orderId: "GV-261229-AB12CD", outcome: "FAILED", note: "test note" }, "x".repeat(40))).status, 401);
    assert.equal(cur().status, "OUT_FOR_DELIVERY");
  });
});

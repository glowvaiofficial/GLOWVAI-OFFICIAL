// Stuck orders: what counts as stuck, when the owner is told, and that the push carries nothing about the customer.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { alertText, cleanState, planAlerts, stuckOrder, stuckReturn, MAX_SENDS, REMIND_AFTER_MS } from "../../lib/shop/opsAlertRules";
import { alertStuck } from "../../lib/shop/opsAlerts";
import { GET } from "../../app/api/cron/stuck-orders/route";

type Doc = Record<string, unknown>;
const NOW = 1_800_000_000_000;
const MIN = 60_000;
const ago = (min: number) => NOW - min * MIN;
const reason = (o: Doc, overlay: Doc | null = null) => stuckOrder("GV-1", { createdAt: ago(600), ...o }, overlay, NOW)?.reason ?? null;

describe("what counts as stuck", () => {
  test("each step has its own patience", () => {
    const cod = { method: "COD" };
    assert.equal(reason({ status: "PLACED", payment: cod, createdAt: ago(10) }), null);
    assert.equal(reason({ status: "PLACED", payment: cod, createdAt: ago(12) }), "no store accepted yet, still asking");
    assert.equal(reason({ status: "VENDOR_ACCEPTED", vendorAcceptedAt: ago(29) }), null);
    assert.equal(reason({ status: "VENDOR_ACCEPTED", vendorAcceptedAt: ago(31) }), "store has not packed it");
    assert.equal(reason({ status: "READY_FOR_PICKUP", vendorReadyAt: ago(14) }), null);
    assert.equal(reason({ status: "READY_FOR_PICKUP", vendorReadyAt: ago(16) }), "packed, no rider");
    assert.equal(reason({ status: "READY_FOR_PICKUP", vendorReadyAt: ago(60), deliveryPartnerId: "r", assignedAt: ago(20) }), null);
    assert.equal(reason({ status: "READY_FOR_PICKUP", vendorReadyAt: ago(60), deliveryPartnerId: "r", assignedAt: ago(41) }), "rider has not picked it up");
    assert.equal(reason({ status: "OUT_FOR_DELIVERY", outForDeliveryAt: ago(89) }), null);
    assert.equal(reason({ status: "OUT_FOR_DELIVERY", outForDeliveryAt: ago(91) }), "out for delivery too long");
    assert.equal(reason({ status: "DELIVERY_FAILED", updatedAt: ago(1) }), "delivery failed");
    assert.equal(reason({ status: "DELIVERED", updatedAt: ago(500) }), null);
  });

  test("a night order waits for the morning and its hour", () => {
    const night = { status: "PLACED", payment: { method: "COD" }, createdAt: ago(660) };
    assert.equal(reason({ ...night, offerStartedAt: NOW + 10 * MIN, openingAt: NOW + 10 * MIN }), null);
    assert.equal(reason({ ...night, offerStartedAt: ago(30), openingAt: ago(30) }), null);
    assert.equal(reason({ ...night, offerStartedAt: ago(70), openingAt: ago(70) }), "no store accepted yet, still asking");
  });

  test("money owed back is reported until staff take it, and a refund on its way is not", () => {
    const paid = { status: "CANCELLED", payment: { method: "ONLINE", status: "PAID", paymentId: "pay_1" }, refundRequested: { at: ago(31) } };
    assert.equal(reason(paid), "cancelled after paying, refund not sent");
    assert.equal(reason({ ...paid, refundRequested: { at: ago(5) } }), null);
    assert.equal(reason(paid, { refund: "APPROVED" }), null);
    assert.equal(reason(paid, { refund: "FAILED" }), "cancelled after paying, refund not sent");
    assert.equal(reason({ status: "CANCELLED", payment: { method: "COD", status: "PENDING" } }), null);
    assert.equal(reason({ status: "CANCELLED", needsReview: true, updatedAt: ago(1) }), "payment or refund needs a check");
  });

  test("an order the admin closed is not stuck", () => {
    for (const fulfilment of ["CANCELLED", "DELIVERED"]) assert.equal(reason({ status: "OUT_FOR_DELIVERY", outForDeliveryAt: ago(900) }, { fulfilment }), null);
  });

  test("a return is reported after a day without an answer", () => {
    const r = (o: Doc) => stuckReturn("RT-1", { orderId: "GV-1", type: "RETURN", ...o }, NOW)?.reason ?? null;
    assert.equal(r({ status: "REQUESTED", createdAt: ago(23 * 60) }), null);
    assert.equal(r({ status: "REQUESTED", createdAt: ago(25 * 60) }), "return request not answered");
    assert.equal(r({ status: "REQUESTED", type: "REPLACEMENT", createdAt: ago(25 * 60) }), "replacement request not answered");
    assert.equal(r({ status: "RECEIVED", updatedAt: ago(25 * 60) }), "item is back, refund not recorded");
    assert.equal(r({ status: "REJECTED", updatedAt: ago(9999) }), null);
  });
});

describe("when the owner is told", () => {
  const item = (id: string, kind = "packing") => ({ key: `${id}__${kind}`, id, reason: "store has not packed it", since: ago(40) });

  test("once, then a day later, then silence; solved orders are forgotten and a new problem tells again", () => {
    let state = {};
    let sent = 0;
    for (let day = 0; day < 6; day++) {
      const now = NOW + day * REMIND_AFTER_MS;
      const first = planAlerts([item("GV-1")], state, now);
      sent += first.send.length;
      const again = planAlerts([item("GV-1")], first.next, now + 15 * MIN);
      assert.equal(again.send.length, 0);
      assert.equal(again.changed, false);
      state = again.next;
    }
    assert.equal(sent, MAX_SENDS);
    assert.equal(planAlerts([item("GV-1", "no-rider")], state, NOW).send.length, 1);
    const solved = planAlerts([], state, NOW);
    assert.deepEqual([solved.next, solved.changed], [{}, true]);
  });

  test("many orders make one push, and a broken state record is ignored", () => {
    const text = alertText(["A", "B", "C", "D", "E", "F"].map((x) => item(`GV-${x}`)));
    assert.equal(text.title, "6 orders need you");
    assert.equal(text.body.split("\n").length, 5);
    assert.match(text.body, /and 2 more in the admin panel$/);
    assert.equal(alertText([item("GV-A")]).title, "1 order needs you");
    assert.deepEqual(cleanState({ a: { lastSentAt: "x" }, b: 4, c: { lastSentAt: 5, sends: 1 } }), { c: { lastSentAt: 5, sends: 1 } });
  });
});

// The store by path, with the equality and "in" filters the check uses.
function fakeStore(docs: Record<string, Doc>) {
  const at = (o: Doc, field: string) => field.split(".").reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], o);
  const query = (col: string, tests: ((o: Doc) => boolean)[]) => ({
    where: (f: string, op: string, v: unknown) => query(col, [...tests, (o) => (op === "in" ? (v as unknown[]).includes(at(o, f)) : at(o, f) === v)]),
    limit: () => query(col, tests),
    get: async () => ({ docs: Object.entries(docs).filter(([p, o]) => p.startsWith(`${col}/`) && tests.every((t) => t(o))).map(([p, o]) => ({ id: p.split("/")[1], data: () => o })) }),
    doc: (id: string) => ({ path: `${col}/${id}`, get: async () => ({ data: () => docs[`${col}/${id}`] }), set: async (v: Doc) => void (docs[`${col}/${id}`] = v) }),
  });
  return { collection: (c: string) => query(c, []), getAll: async (...refs: { path: string }[]) => refs.map((r) => ({ data: () => docs[r.path] })) } as never;
}

describe("the run", () => {
  const PRIVATE = { customerName: "Asha Private", phone: "9000000001", address: { line1: "12 Secret Street" } };
  const start = (): Record<string, Doc> => ({
    "admin_config/opsAlerts": { uids: ["owner-uid", 5, "bad id!"] },
    "orders/GV-1": { status: "VENDOR_ACCEPTED", vendorAcceptedAt: ago(45), createdAt: ago(50), ...PRIVATE },
    "orders/GV-2": { status: "OUT_FOR_DELIVERY", outForDeliveryAt: ago(300), createdAt: ago(400), ...PRIVATE },
    "admin_orders/GV-2": { fulfilment: "CANCELLED" },
    "returns/RT-1": { status: "REQUESTED", type: "RETURN", orderId: "GV-9", createdAt: ago(3000), note: "private words" },
  });

  test("tells only the listed account, once, without customer details", async () => {
    const docs = start();
    const calls: [string, { title: string; body: string }][] = [];
    const push = async (uid: string, text: { title: string; body: string }) => (calls.push([uid, text]), 1);
    assert.deepEqual(await alertStuck(fakeStore(docs), NOW, push), { stuck: 2, told: 2, delivered: 1 });
    assert.deepEqual(await alertStuck(fakeStore(docs), NOW + 15 * MIN, push), { stuck: 2, told: 0, delivered: 0 });
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "owner-uid");
    assert.equal(calls[0][1].body, "GV-1: store has not packed it\nGV-9: return request not answered");
    assert.doesNotMatch(JSON.stringify([calls, docs["admin_config/opsAlertState"]]), /Asha|9000000001|Secret|private words/);
  });

  test("a push no phone took is tried again, and nobody is told while the list is empty", async () => {
    const docs = start();
    assert.equal((await alertStuck(fakeStore(docs), NOW, async () => 0)).told, 0);
    assert.equal(docs["admin_config/opsAlertState"], undefined);
    assert.equal((await alertStuck(fakeStore(docs), NOW, async () => 1)).told, 2);
    docs["admin_config/opsAlerts"] = { uids: [] };
    assert.equal((await alertStuck(fakeStore(docs), NOW, async () => assert.fail("nobody to tell"))).stuck, 2);
  });

  test("the route answers only the scheduler", async () => {
    const before = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret-123456";
    try {
      const call = (auth?: string) => GET(new NextRequest("https://glowvai.in/api/cron/stuck-orders", { headers: auth ? { authorization: auth } : {} }));
      assert.equal((await call()).status, 401);
      assert.equal((await call("Bearer wrong")).status, 401);
      process.env.CRON_SECRET = "";
      assert.equal((await call("Bearer ")).status, 503);
    } finally {
      if (before === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = before;
    }
  });
});

// An order never runs out: stores are asked round after round until one accepts or the customer cancels (owner decision, 25 Dec 2026).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { askInRounds, askToKeepOffering, parseKeepRequest, SESSION_MS, SESSION_STEP_MS } from "../../lib/shop/keepOffering";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "../../lib/shop/refunds";
import { nextOpenAt } from "../../lib/shop/slots";
import { orderStillRinging, poolDue, POOL_GAP_MS, RING_LATER_GAP_MS, ringDue, RING_FAST_REPEATS } from "../../lib/vendor/offerRing";
import { heldUntil, roundEndsAt } from "../../lib/vendor/offerWindow";
import { DECLINE_REST_MS, offerBlock } from "../../lib/vendor/orders";
import type { OperatingVendor } from "../../lib/vendor/state";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOON = Date.UTC(2026, 11, 25, 6, 30); // 12:00 IST
const SECRET = "test-secret-test-secret-test-secret-1234";
const ENV = { INTERNAL_API_SECRET: SECRET, NEXT_PUBLIC_SITE_URL: "https://shop.test/" };
type Doc = Record<string, unknown>;
const order = (over: Doc = {}): Doc => ({ status: "PLACED", vendorId: null, payment: { method: "COD" }, createdAt: NOON, shippingAddress: { pincode: "500001" }, ...over });
const vendor = (uid = "v1") => ({ uid, canOperate: true, isOnline: true, servicePincodes: ["500001"], areaPincodes: null }) as unknown as OperatingVendor;

describe("the only store lets the order pass", () => {
  test("it stays on offer and keeps ringing, cash or paid online, all day", () => {
    for (const o of [order(), order({ payment: { method: "ONLINE", status: "PAID", paymentId: "pay_1" } })])
      for (const at of [0, 5 * MIN, 6 * MIN, 7 * MIN, HOUR, 9 * HOUR]) {
        assert.equal(offerBlock(o, vendor(), NOON + at), null);
        assert.equal(orderStillRinging(o, NOON + at), true);
      }
  });
  test("each round has its own countdown", () => {
    assert.equal(roundEndsAt(order(), NOON + MIN), NOON + 5 * MIN);
    assert.equal(roundEndsAt(order(), NOON + 5 * MIN), NOON + 10 * MIN);
    assert.equal(roundEndsAt(order({ offerWindowMs: 3 * MIN }), NOON + 7 * MIN), NOON + 9 * MIN);
    const night = order({ offerStartedAt: NOON, openingAt: NOON, offerWindowMs: 5 * MIN });
    assert.equal(roundEndsAt(night, NOON + MIN), NOON + HOUR);
    assert.equal(roundEndsAt(night, NOON + 61 * MIN), NOON + 65 * MIN);
  });
  test("rings every 45 s at first, then every 2 minutes without end", () => {
    assert.equal(ringDue({ lastAt: NOON - 45_000, repeats: RING_FAST_REPEATS - 1 }, NOON), true);
    assert.equal(ringDue({ lastAt: NOON - 45_000, repeats: RING_FAST_REPEATS }, NOON), false);
    assert.equal(ringDue({ lastAt: NOON - RING_LATER_GAP_MS, repeats: 500 }, NOON), true);
  });
  test("only a store, the customer or staff end it", () => {
    assert.equal(orderStillRinging(order({ status: "CANCELLED" }), NOON + HOUR), false);
    assert.equal(orderStillRinging(order({ vendorUid: "v2", vendorId: "VAPP-v2" }), NOON + HOUR), false);
  });
});

describe("a store that says no", () => {
  const said = (reason: string, at: number, uid = "v1") => order({ dispatch: { declinedBy: [uid], declines: [{ vendorUid: uid, reason, at }] } });
  test("is left alone for a while and then asked again, the others at once", () => {
    const busy = said("STORE_BUSY", NOON);
    assert.equal(offerBlock(busy, vendor(), NOON + MIN), "DECLINED");
    assert.equal(offerBlock(busy, vendor("v2"), NOON + MIN), null);
    assert.equal(offerBlock(busy, vendor(), NOON + DECLINE_REST_MS), null);
  });
  test("never gets it again when it has no stock; otherwise its latest answer counts", () => {
    assert.equal(offerBlock(said("OUT_OF_STOCK", NOON), vendor(), NOON + 48 * HOUR), "DECLINED");
    assert.equal(offerBlock(said("OUT_OF_STOCK", NOON), vendor("v2"), NOON + MIN), null);
    const twice = order({ dispatch: { declinedBy: ["v1"], declines: [{ vendorUid: "v1", reason: "OTHER", at: NOON }, { vendorUid: "v1", reason: "OTHER", at: NOON + HOUR }] } });
    assert.equal(offerBlock(twice, vendor(), NOON + HOUR + MIN), "DECLINED");
  });
  test("without a recorded time it is not asked again", () => {
    assert.equal(offerBlock(order({ dispatch: { declinedBy: ["v1"] } }), vendor(), NOON + 9 * HOUR), "DECLINED");
  });
});

describe("closing time", () => {
  const NINE_PM = NOON + 9 * HOUR;
  const CLOSE = NINE_PM + 30 * MIN;
  test("an order still waiting rests for the night and goes on at 9 am", () => {
    const o = order({ createdAt: NINE_PM });
    const morning = nextOpenAt(CLOSE);
    assert.equal(heldUntil(o, CLOSE - 1), null);
    for (const at of [CLOSE, CLOSE + 4 * HOUR, morning - 1]) {
      assert.equal(heldUntil(o, at), morning);
      assert.equal(orderStillRinging(o, at), false);
      assert.equal(offerBlock(o, vendor(), at), null, "a store that is open at night may still take it");
    }
    assert.equal(orderStillRinging(o, morning), true);
    assert.equal(offerBlock(o, vendor(), morning), null);
  });
  test("one placed just before closing still gets its whole first round", () => {
    const o = order({ createdAt: CLOSE - MIN });
    assert.equal(orderStillRinging(o, CLOSE + 3 * MIN), true);
    assert.equal(orderStillRinging(o, CLOSE + 4 * MIN), false);
  });
});

test("stores that were off are looked up again every five minutes, never while the first call runs", () => {
  assert.equal(poolDue(order(), undefined, NOON + 30_000), false);
  assert.equal(poolDue(order(), NOON, NOON + POOL_GAP_MS - 1), false);
  assert.equal(poolDue(order(), NOON, NOON + POOL_GAP_MS), true);
  assert.equal(poolDue(order({ status: "CANCELLED" }), NOON, NOON + HOUR), false);
});

describe("the rounds of one function", () => {
  const run = async (answers: (boolean | Error)[]) => {
    let t = 0;
    let i = 0;
    const rounds = await askInRounds(
      async () => {
        const a = answers[Math.min(i++, answers.length - 1)];
        if (a instanceof Error) throw a;
        return a;
      },
      { clock: () => t, wait: async (ms) => void (t += ms) },
    );
    return { rounds, t };
  };
  test("stop as soon as nothing waits, survive a failed read, and end before the function does", async () => {
    assert.deepEqual(await run([false]), { rounds: 1, t: 0 });
    assert.equal((await run([true, new Error("down"), true, false])).rounds, 4);
    const all = await run([true]);
    assert.equal(all.rounds, SESSION_MS / SESSION_STEP_MS + 1);
    assert.ok(all.t < 300_000);
  });
});

describe("asking the second function", () => {
  const sender = (result: number | Error) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const send = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (result instanceof Error) throw result;
      return new Response("{}", { status: result });
    }) as unknown as typeof fetch;
    return { calls, send };
  };
  test("sends a signed request with the order id only", async () => {
    const { calls, send } = sender(200);
    assert.equal(await askToKeepOffering("GV-1", NOON, ENV, send), true);
    assert.equal(calls[0].url, "https://shop.test/api/shop/internal/keep-offering");
    const headers = calls[0].init.headers as Record<string, string>;
    const rawBody = String(calls[0].init.body);
    assert.deepEqual(verifyInternalRequest({ secret: SECRET, timestamp: headers[TIMESTAMP_HEADER], signature: headers[SIGNATURE_HEADER], rawBody, now: NOON }), { ok: true });
    assert.equal(parseKeepRequest(JSON.parse(rawBody)), "GV-1");
  });
  test("a missing setting or a failure never throws", async () => {
    const { calls, send } = sender(200);
    assert.equal(await askToKeepOffering("GV-1", NOON, { ...ENV, INTERNAL_API_SECRET: "" }, send), false);
    assert.equal(calls.length, 0);
    assert.equal(await askToKeepOffering("GV-1", NOON, ENV, sender(503).send), false);
    assert.equal(await askToKeepOffering("GV-1", NOON, ENV, sender(new Error("down")).send), false);
  });
  test("only a plain order id is accepted", () => {
    for (const body of [null, {}, { orderId: 1 }, { orderId: "" }, { orderId: "a/b" }, { orderId: "x".repeat(141) }]) assert.equal(parseKeepRequest(body), null);
  });
});

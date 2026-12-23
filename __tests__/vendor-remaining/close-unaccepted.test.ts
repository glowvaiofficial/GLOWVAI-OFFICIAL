import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { askToClose, CLOSE_ASK_WITHIN_MS, CLOSE_MAX_WAIT_MS, closeAtOf, closesUnaccepted, closeWaitMs, parseCloseRequest } from "../../lib/shop/closeUnaccepted";
import { isExpiredUnaccepted } from "../../lib/shop/expireRules";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "../../lib/shop/refunds";
import { RING_GAP_MS, RING_MAX_REPEATS } from "../../lib/vendor/offerRing";

const NOW = 1_800_000_000_000;
const SECRET = "test-secret-test-secret-test-secret-1234";
const ENV = { INTERNAL_API_SECRET: SECRET, NEXT_PUBLIC_SITE_URL: "https://shop.test/" };
const order = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ status: "PLACED", vendorId: null, payment: { method: "COD" }, createdAt: NOW, ...over });

function sender(result: number | Error) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (result instanceof Error) throw result;
    return new Response("{}", { status: result });
  }) as unknown as typeof fetch;
  return { calls, send };
}

describe("when an unaccepted cash order closes", () => {
  test("one second after the offer and its grace minute, and the close rule agrees", () => {
    assert.equal(closeAtOf(order()), NOW + 361_000);
    assert.equal(closeAtOf(order({ offerWindowMs: 180_000 })), NOW + 241_000);
    assert.equal(closeAtOf(order({ offerStartedAt: NOW + 5_000 })), NOW + 366_000);
    assert.equal(isExpiredUnaccepted(order(), closeAtOf(order())), true);
  });

  test("only a waiting cash order is closed by the system", () => {
    assert.equal(closesUnaccepted(order()), true);
    assert.equal(closesUnaccepted(order({ dispatch: { targetVendorUid: "v1", targetUntil: NOW + 3_600_000 } })), true);
    for (const o of [undefined, order({ status: "CANCELLED" }), order({ vendorId: "VAPP-v1" }), order({ payment: { method: "UPI" } }), order({ subscriptionId: "s1" })]) assert.equal(closesUnaccepted(o), false);
  });

  test("the wait never passes the function's own limit and is never negative", () => {
    assert.equal(closeWaitMs(order(), NOW + 100_000), 261_000);
    assert.equal(closeWaitMs(order(), NOW), CLOSE_MAX_WAIT_MS);
    assert.equal(closeWaitMs(order(), NOW + 3_600_000), 0);
    assert.ok(CLOSE_ASK_WITHIN_MS < CLOSE_MAX_WAIT_MS && CLOSE_MAX_WAIT_MS < 300_000);
  });

  test("the ringing function gets at least two tries at asking before it ends", () => {
    for (const offerWindowMs of [180_000, 300_000]) {
      const rounds = Array.from({ length: RING_MAX_REPEATS }, (_, i) => (i + 1) * (RING_GAP_MS + 1_000));
      const usable = rounds.filter((at) => at < offerWindowMs && closeAtOf(order({ offerWindowMs })) - (NOW + at) <= CLOSE_ASK_WITHIN_MS);
      assert.ok(usable.length >= 2);
    }
  });
});

describe("asking the second function", () => {
  test("a signed request goes out once the close is near enough", async () => {
    const { calls, send } = sender(200);
    assert.equal(await askToClose("GV-1", order(), NOW + 46_000, ENV, send), false);
    assert.equal(calls.length, 0);
    const now = NOW + 92_000;
    assert.equal(await askToClose("GV-1", order(), now, ENV, send), true);
    assert.equal(calls[0].url, "https://shop.test/api/shop/internal/close-unaccepted");
    const headers = calls[0].init.headers as Record<string, string>;
    const rawBody = String(calls[0].init.body);
    assert.deepEqual(verifyInternalRequest({ secret: SECRET, timestamp: headers[TIMESTAMP_HEADER], signature: headers[SIGNATURE_HEADER], rawBody, now }), { ok: true });
    assert.equal(parseCloseRequest(JSON.parse(rawBody)), "GV-1");
  });

  test("skipped quietly when the secret or address is missing, or the order is not closed by the system", async () => {
    const { calls, send } = sender(200);
    const now = NOW + 92_000;
    assert.equal(await askToClose("GV-1", order(), now, { ...ENV, INTERNAL_API_SECRET: "" }, send), true);
    assert.equal(await askToClose("GV-1", order(), now, { ...ENV, NEXT_PUBLIC_SITE_URL: undefined }, send), true);
    assert.equal(await askToClose("GV-1", order({ payment: { method: "UPI" } }), now, ENV, send), true);
    assert.equal(calls.length, 0);
  });

  test("a refused or failed request is tried again later and never throws", async () => {
    assert.equal(await askToClose("GV-1", order(), NOW + 92_000, ENV, sender(503).send), false);
    assert.equal(await askToClose("GV-1", order(), NOW + 92_000, ENV, sender(new Error("down")).send), false);
  });

  test("only a plain order id is accepted", () => {
    for (const body of [null, {}, { orderId: 1 }, { orderId: "" }, { orderId: "a/b" }, { orderId: "x".repeat(141) }]) assert.equal(parseCloseRequest(body), null);
  });
});

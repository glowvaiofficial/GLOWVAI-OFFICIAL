import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_AVAILABILITY_BODY_BYTES, parseAvailabilityRequest } from "@/lib/catalog/availability";
import { fetchAvailability } from "@/glowvai-app/features/shop/availability/availabilityApi";
import { AvailabilityCache } from "@/glowvai-app/features/shop/availability/availabilityCache";
import { FAIL_OPEN, buildRequestBody, chunkRequests, decideView, parseAvailabilityResponse, type AvailabilityAnswer, type AvailabilityRequestItem } from "@/glowvai-app/features/shop/availability/availabilityRules";

const PIN = "520010";
const ids = (n: number, prefix = "p") => Array.from({ length: n }, (_, i) => ({ productId: `${prefix}${i}` }));
const no: AvailabilityAnswer = { degraded: false, items: { a: { available: false, reason: "NO_STORE_NEARBY" } } };

function setup(answer: AvailabilityAnswer | Error) {
  const calls: { pincode: string; items: AvailabilityRequestItem[] }[] = [];
  const clock = { now: 1_000_000 };
  const cache = new AvailabilityCache(async (pincode, items) => {
    calls.push({ pincode, items });
    if (answer instanceof Error) throw answer;
    return answer;
  }, () => clock.now);
  return { cache, calls, clock };
}

test("cards on screen share calls of at most 40 products, each asked once", async () => {
  const { cache, calls } = setup({ degraded: false, items: {} });
  for (const row of ids(95)) cache.request(PIN, [row]);
  cache.request(PIN, ids(95));
  const flying = cache.flush();
  cache.request(PIN, ids(95)); // still on its way: not asked again
  await flying;
  await cache.flush();
  assert.deepEqual(calls.map((c) => c.items.length), [40, 40, 15]);
});

test("nothing is asked without a valid pincode, and everything is available", async () => {
  const { cache, calls } = setup(no);
  for (const pin of [null, "", "012345", "5200"]) cache.request(pin, [{ productId: "a" }]);
  await cache.flush();
  assert.equal(calls.length, 0);
  assert.equal(decideView(null, cache.get(null, "a")).state, "available");
});

test("a definite no shows the tag, is kept 60 seconds, and belongs to its pincode", async () => {
  const { cache, calls, clock } = setup(no);
  let told = 0;
  cache.subscribe(() => { told += 1; });
  cache.request(PIN, [{ productId: "a" }]);
  await cache.flush();
  const view = decideView(PIN, cache.get(PIN, "a"));
  assert.equal(view.state === "unavailable" && view.tag, "Unavailable near you");
  assert.equal(told, 1);
  assert.equal(decideView("530001", cache.get("530001", "a")).state, "available");
  clock.now += 59_000;
  cache.request(PIN, [{ productId: "a" }]);
  await cache.flush();
  assert.equal(calls.length, 1);
  clock.now += 1_000;
  cache.request(PIN, [{ productId: "a" }]);
  assert.equal(decideView(PIN, cache.get(PIN, "a")).state, "unavailable"); // no flicker while the new answer loads
  await cache.flush();
  assert.equal(calls.length, 2);
});

test("a no turns into a yes once a store opens and the product is asked again", async () => {
  let open = false;
  let now = 1_000_000;
  const cache = new AvailabilityCache(async () => (open ? { degraded: false, items: { a: { available: true, reason: null } } } : no), () => now);
  cache.request(PIN, [{ productId: "a" }]);
  await cache.flush();
  assert.equal(decideView(PIN, cache.get(PIN, "a")).state, "unavailable");
  open = true;
  now += 61_000; // the gap useAvailability leaves between asks
  cache.request(PIN, [{ productId: "a" }]);
  await cache.flush();
  assert.equal(decideView(PIN, cache.get(PIN, "a")).state, "available");
});

test("errors and degraded answers leave every product available, and are asked again after 10 seconds", async () => {
  for (const bad of [new Error("offline"), FAIL_OPEN]) {
    const { cache, calls, clock } = setup(bad);
    cache.request(PIN, [{ productId: "a" }]);
    await cache.flush();
    assert.equal(decideView(PIN, cache.get(PIN, "a")).state, "available");
    clock.now += 10_000;
    cache.request(PIN, [{ productId: "a" }]);
    await cache.flush();
    assert.equal(calls.length, 2);
  }
  for (const data of [null, "x", [], {}, { items: [] }, { degraded: true, items: { a: { available: false } } }]) assert.equal(parseAvailabilityResponse(data).degraded, true);
});

test("a malformed product id is never sent, so it cannot spoil the call for the others", async () => {
  const { cache, calls } = setup(no);
  cache.request(PIN, [{ productId: "bad id/1" }, { productId: "" }, { productId: "a" }]);
  await cache.flush();
  assert.deepEqual(calls[0].items.map((i) => i.productId), ["a"]);
});

test("every call is one the endpoint accepts, even with the longest ids", () => {
  const long = ids(80, "x".repeat(136)).map((r, i) => ({ ...r, variantId: i % 2 ? "v".repeat(40) : null }));
  for (const chunk of chunkRequests([...long, { productId: long[0].productId, variantId: "other" }])) {
    const body = buildRequestBody(PIN, chunk);
    assert.ok(JSON.stringify(body).length <= MAX_AVAILABILITY_BODY_BYTES);
    assert.equal(parseAvailabilityRequest(body).ok, true);
    assert.equal(new Set(body.productIds).size, body.productIds.length);
  }
});

test("the call fails open on a refused, unreadable or failed response", async () => {
  const reply = (r: () => Response) => fetchAvailability(PIN, [{ productId: "a" }], (async () => r()) as typeof fetch);
  assert.deepEqual(await reply(() => Response.json({ items: { a: { available: false, reason: "NO_STORE_NEARBY" } } })), no);
  assert.equal((await reply(() => Response.json({ ok: false }, { status: 429 }))).degraded, true);
  assert.equal((await reply(() => new Response("<html>"))).degraded, true);
  assert.equal((await reply(() => { throw new Error("offline"); })).degraded, true);
});

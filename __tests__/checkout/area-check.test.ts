import { test } from "node:test";
import assert from "node:assert/strict";
import { AreaCheck, NO_STORE_MESSAGE, PROBE_ID, decideArea, isValidPincode } from "@/glowvai-app/features/commerce/lib/areaCheck";
import { defaultEtaMinutes, etaMinutesFor } from "@/glowvai-app/features/commerce/lib/deliveryEta";
import type { AvailabilityAnswer } from "@/glowvai-app/features/shop/availability/availabilityRules";

const VIZAG = "530017";
const YES = { ok: true, serviceable: true, area: null };
const store = (reason: "NO_STORE_NEARBY" | "OUT_OF_STOCK"): AvailabilityAnswer => ({ items: { [PROBE_ID]: { available: false, reason } }, degraded: false });
const DOWN: AvailabilityAnswer = { items: {}, degraded: true };

test("any Indian pincode is accepted, not only Vijayawada", () => {
  for (const pin of ["520010", VIZAG, "110001"]) assert.equal(isValidPincode(pin), true, pin);
  for (const pin of ["", "52001", "012345", "53001A"]) assert.equal(isValidPincode(pin), false, pin);
});

test("the server decides: a store that is on means served, none means unavailable", () => {
  assert.equal(decideArea(YES, store("OUT_OF_STOCK")).state, "served");
  assert.deepEqual(decideArea(YES, store("NO_STORE_NEARBY")), { state: "unserved", message: NO_STORE_MESSAGE });
  assert.deepEqual(decideArea({ ok: true, serviceable: false, message: "Not here." }, store("OUT_OF_STOCK")), { state: "unserved", message: "Unavailable near you. Not here." });
});

test("a failed check never refuses and never claims delivery", () => {
  assert.equal(decideArea(null, DOWN).state, "unknown");
  assert.equal(decideArea(YES, DOWN).state, "unknown");
  assert.equal(decideArea(null, store("OUT_OF_STOCK")).state, "unknown");
  assert.equal(decideArea(null, store("NO_STORE_NEARBY")).state, "unserved");
});

test("asks once a minute, so a store switched on is noticed", async () => {
  let now = 0;
  let calls = 0;
  let on = false;
  const check = new AreaCheck(async () => YES, async () => (calls++, store(on ? "OUT_OF_STOCK" : "NO_STORE_NEARBY")), () => now);
  assert.equal(check.get(VIZAG).state, "checking");
  await Promise.all([check.request(VIZAG), check.request(VIZAG)]);
  assert.equal(check.get(VIZAG).state, "unserved");
  on = true;
  await check.request(VIZAG);
  assert.equal(calls, 1);
  now = 60_000;
  await check.request(VIZAG);
  assert.equal(check.get(VIZAG).state, "served");
  await check.request("0123");
  assert.equal(calls, 2);
  assert.equal(check.get("0123").state, "none");
});

test("a failed check is asked again after 10 seconds, not at once", async () => {
  let now = 0;
  let calls = 0;
  const check = new AreaCheck(async () => YES, async () => (calls++ === 0 ? DOWN : store("OUT_OF_STOCK")), () => now);
  await check.request(VIZAG);
  assert.equal(check.get(VIZAG).state, "unknown");
  now = 9_000;
  await check.request(VIZAG);
  assert.equal(calls, 1);
  now = 10_000;
  await check.request(VIZAG);
  assert.equal(check.get(VIZAG).state, "served");
});

test("a NOT_SERVICEABLE order answer is remembered; other refusals are not", () => {
  const check = new AreaCheck(async () => YES, async () => DOWN);
  assert.equal(check.noteRefusal(VIZAG, { status: 409, data: { code: "OUT_OF_STOCK" }, error: "x" }), false);
  assert.equal(check.noteRefusal(VIZAG, { status: 409, data: { code: "NOT_SERVICEABLE" }, error: "Try another address." }), true);
  assert.deepEqual(check.get(VIZAG), { state: "unserved", message: "Unavailable near you. Try another address." });
});

test("minutes known for Vijayawada are not shown in another city", () => {
  const areas = [{ id: "a", name: "MG Road, Labbipet", pincode: "520010", quickCommerceAvailable: true, estimatedMinutes: 15, deliveryFee: 0 }];
  assert.equal(etaMinutesFor("12 MG Road", "520008", areas), 15);
  assert.equal(etaMinutesFor("12 MG Road", VIZAG, areas), undefined);
  assert.equal(defaultEtaMinutes(VIZAG), 0);
});

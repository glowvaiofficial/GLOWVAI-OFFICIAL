import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDeliveryRules, OUTSIDE_AREA_MESSAGE } from "../../lib/delivery/rules";
import { BUSY_LINE, FAR_APOLOGY, choseToStay, lateNote, promiseNow, withTrip, type Trip } from "../../lib/promise/rules";
import { giftDue } from "../../lib/shop/gifts";
import { readGiftDue } from "../../lib/shop/giftsStore";
import { canJoinTrip, orderStops } from "../../lib/rider/dispatch/group";
import { serviceVerdict } from "../../lib/shop/serviceAreas";
import { stuckOrder } from "../../lib/shop/opsAlertRules";

const NOON = Date.UTC(2027, 0, 2, 12) - 5.5 * 3_600_000;
const MIN = 60_000;
const OFF = cleanDeliveryRules(null);

test("defaults keep everything the owner has not chosen off, and wrong values take the default", () => {
  assert.deepEqual([OFF.packingMinutes, OFF.lastFastMinute, OFF.groupingKm, OFF.groupingMinutes, OFF.groupingEnabled], [5, 1290, 2, 10, false]);
  assert.deepEqual([OFF.pincodes, OFF.farDistanceKm, OFF.farMinutes, OFF.secondOrderGift, OFF.giftsStack, OFF.acceptSeconds], [[], null, null, false, false, null]);
  const r = cleanDeliveryRules({ packingMinutes: 999, lastFastTime: "20:15", pincodes: ["520001", "x", "520001"], groupingEnabled: "yes", farDistanceKm: "6" });
  assert.deepEqual([r.packingMinutes, r.lastFastMinute, r.pincodes, r.groupingEnabled, r.farDistanceKm], [5, 20 * 60 + 15, ["520001"], false, 6]);
});

test("the quick promise stays only when the real time fits; far and busy say why", () => {
  const free = promiseNow([{ online: true, backAt: null }], [{ open: 0 }], NOON)!;
  const trip = (minutes: number, baseMinutes = minutes, km = 3): Trip => ({ minutes, baseMinutes, km, travel: "ROAD" });
  const near = withTrip(free, trip(18), OFF, NOON);
  assert.equal(near.mode, "INSTANT");
  assert.deepEqual(near.range, { fromMinutes: 15, toMinutes: 25 });
  assert.deepEqual(withTrip(free, trip(8), OFF, NOON).range, { fromMinutes: 10, toMinutes: 20 });
  const slow = withTrip(free, trip(44, 20), OFF, NOON);
  assert.equal(slow.headline, "Delivery in about 45 minutes");
  assert.equal(slow.reason, undefined, "a wait is not blamed on the distance");
  assert.equal(withTrip(free, trip(44), OFF, NOON).reason, "FAR", "with no limit set, far is a road longer than the quick promise");
  assert.equal(withTrip(free, trip(44, 44, 5), { ...OFF, farDistanceKm: 8 }, NOON).reason, undefined, "a limit that is set decides alone");
  const far = withTrip(free, trip(44, 44, 12), { ...OFF, farDistanceKm: 8 }, NOON);
  assert.equal(far.reason, "FAR");
  assert.equal(far.notice!.body, FAR_APOLOGY);
  const busy = promiseNow([{ online: true, backAt: null }], [{ open: 1 }], NOON)!;
  assert.match(busy.notice!.body, new RegExp(BUSY_LINE));
  assert.equal(withTrip(busy, trip(50, 20), OFF, NOON).reason, "BUSY");
  assert.doesNotMatch(FAR_APOLOGY + BUSY_LINE + OUTSIDE_AREA_MESSAGE, /[–—]| - |vendor|insurance|store closed/i);
});

test("an earlier last time for the quick promise", () => {
  const evening = NOON + 8.5 * 60 * MIN; // 8:30 pm
  assert.equal(choseToStay(NOON, evening), true);
  assert.equal(choseToStay(NOON, evening, 20 * 60), false);
  assert.equal(choseToStay(evening - 10 * MIN, evening, 20 * 60), true);
});

test("one gift at a time, the other kept, and a cancelled order gives it back", async () => {
  const rules = { secondOrderGift: true, giftsStack: false };
  const first = { status: "DELIVERED", farApology: true };
  assert.deepEqual(giftDue([first], rules), { reasons: ["SECOND_ORDER"] });
  assert.deepEqual(giftDue([first], { ...rules, giftsStack: true }), { reasons: ["SECOND_ORDER", "FAR_ORDER"] });
  const second = { status: "DELIVERED", gift: { reasons: ["SECOND_ORDER"] } };
  assert.deepEqual(giftDue([first, second], rules), { reasons: ["FAR_ORDER"] });
  assert.equal(giftDue([first, second, { status: "PLACED", gift: { reasons: ["FAR_ORDER"] } }], rules), null);
  assert.equal(giftDue([], rules), null, "not on the first order");

  // Read from the store: the third order was cancelled by the admin, so its gift is owed again.
  const rows: Record<string, Record<string, unknown>> = { a: first, b: second, c: { status: "PLACED", gift: { reasons: ["FAR_ORDER"] } } };
  const store = {
    collection: (name: string) => ({
      where: () => ({ limit: () => ({ get: async () => ({ docs: Object.entries(rows).map(([id, d]) => ({ id, data: () => d })) }) }) }),
      doc: (id: string) => `${name}/${id}`,
    }),
    getAll: async (...refs: string[]) => refs.map((r) => ({ data: () => (r === "admin_orders/c" ? { fulfilment: "CANCELLED" } : undefined) })),
  };
  assert.deepEqual(await readGiftDue(store as never, "u1", rules), { reasons: ["FAR_ORDER"] });
});

test("orders ride together only when close, fresh and on time", () => {
  const store = { lat: 16.5, lng: 80.6 };
  const order = (lat: number, over = {}) => ({ vendorUid: "v", status: "PACKED", createdAt: NOON, customerLocation: { lat, lng: 80.6 }, promise: { mode: "INSTANT", etaAt: NOON + 40 * MIN }, ...over });
  const rules = { groupingKm: 2, groupingMinutes: 10 };
  assert.equal(canJoinTrip(order(16.52), [order(16.51)], store, rules, NOON), true);
  assert.equal(canJoinTrip(order(16.56), [order(16.51)], store, rules, NOON), false, "too far apart");
  assert.equal(canJoinTrip(order(16.52, { createdAt: NOON + 11 * MIN }), [order(16.51)], store, rules, NOON), false);
  assert.equal(canJoinTrip(order(16.52), [order(16.51, { status: "OUT_FOR_DELIVERY" })], store, rules, NOON), false);
  assert.equal(canJoinTrip(order(16.52, { promise: { mode: "INSTANT", etaAt: NOON + 2 * MIN } }), [order(16.51)], store, rules, NOON), false);
  const at = (x: number) => ({ point: { lat: x, lng: 0 }, x });
  assert.deepEqual(orderStops({ lat: 0, lng: 0 }, [at(3), at(1), at(2)], (a, b) => Math.abs(a.lat - b.lat)).map((s) => s.x), [1, 2, 3]);
});

test("the delivery area list refuses outside it, and an empty one refuses nothing", async () => {
  const store = (pincodes: string[]) => ({
    collection: (name: string) => ({
      doc: () => ({ get: async () => ({ exists: true, data: () => ({ pincodes }) }) }),
      limit: () => ({ get: async () => (name === "admin_serviceAreas" ? { docs: [] } : { docs: [] }) }),
    }),
  });
  assert.equal((await serviceVerdict(store([]) as never, "500001")).serviceable, true);
  const out = await serviceVerdict(store(["520001"]) as never, "500001");
  assert.equal(out.serviceable === false && out.message, OUTSIDE_AREA_MESSAGE);
});

test("past the promised time: a sorry line and one alert", () => {
  const promise = { mode: "INSTANT" as const, etaAt: NOON };
  assert.equal(lateNote(promise, 4, NOON), null);
  assert.match(lateNote(promise, 20, NOON)!.message, /^Sorry/);
  // Late with no live estimate: no time is made up.
  assert.deepEqual(lateNote(promise, null, NOON + 60 * MIN), { etaAt: null, message: "Sorry, your order is running late. We are working on it." });
  const order = { status: "OUT_FOR_DELIVERY", outForDeliveryAt: NOON, updatedAt: NOON, createdAt: NOON - 30 * MIN, promise };
  assert.equal(stuckOrder("GV-1", order, null, NOON + 10 * MIN)!.key, "GV-1__late");
  assert.equal(stuckOrder("GV-1", order, { fulfilment: "DELIVERED" }, NOON + 10 * MIN), null);
});

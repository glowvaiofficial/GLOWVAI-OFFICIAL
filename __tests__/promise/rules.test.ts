import { test } from "node:test";
import assert from "node:assert/strict";
import { choseToStay, aboutText, clientShowsPromise, isLater, mustMove, nextMorningAt, offerTimesFor, promiseNow, promiseTimeOf } from "../../lib/promise/rules";
import { expectedBackAt, offlineOf, parseOffline, waitsForPickup } from "../../lib/vendor/offline";
import { pointForStore, trackStage, trackTimes } from "../../lib/vendor/track";
import { riderGoesOff, riderReminder } from "../../lib/rider/closingRules";

const ist = (day: number, h: number, m = 0) => Date.UTC(2027, 0, day, h, m) - 5.5 * 3_600_000;
const MIN = 60_000;
const on = { online: true, backAt: null };
const closed = { online: false, backAt: null };
const free = { open: 0 };
const busy = { open: 1 };

test("30 minutes only while a store is on and a rider is free", () => {
  const noon = ist(2, 12);
  const p = promiseNow([closed, on], [busy, free], noon)!;
  assert.equal(p.mode, "INSTANT");
  assert.equal(p.headline, "Delivery in 30 minutes");
  assert.equal(p.etaAt, noon + 30 * MIN);
  assert.equal(p.notice, null);
  assert.notEqual(promiseNow([on], [], noon)!.mode, "INSTANT");
  assert.notEqual(promiseNow([on], [busy], noon)!.mode, "INSTANT");
  assert.notEqual(promiseNow([closed], [free], noon)!.mode, "INSTANT");
  assert.equal(promiseNow([], [free], noon), null, "no store covers the place: nothing is promised");
});

test("busy riders give the time of the next free one, no rider gives no number", () => {
  assert.equal(promiseNow([on], [{ open: 2 }, busy], ist(2, 12))!.headline, "Delivery in about 1 hour");
  const none = promiseNow([on], [], ist(2, 12))!;
  assert.deepEqual([none.mode, none.etaAt, none.headline], ["LATER_TODAY", null, "Delivery later today"]);
  assert.equal(promiseNow([on], [], ist(2, 20, 30))!.mode, "NEXT_MORNING");
});

test("a break before 9:30 pm means later today: the time back plus 30 minutes", () => {
  const now = ist(2, 14);
  const p = promiseNow([{ online: false, backAt: ist(2, 14, 30) }], [free], now)!;
  assert.deepEqual([p.mode, p.headline, p.etaAt], ["LATER_TODAY", "Delivery in about 1 hour", ist(2, 15)]);
  assert.match(p.notice!.body, /briefly unavailable.*about 1 hour/);
  assert.equal(promiseNow([{ online: false, backAt: ist(2, 21, 45) }], [free], now)!.mode, "NEXT_MORNING");
  assert.equal(promiseNow([{ online: false, backAt: now - 20 * MIN }], [free], now)!.etaMinutes, 60);
  assert.equal(promiseNow([{ online: false, backAt: now - 61 * MIN }], [free], now)!.mode, "NEXT_MORNING");
});

test("closed for the day, and the night: the coming morning, in the right words", () => {
  const evening = promiseNow([closed], [free], ist(2, 18))!;
  assert.deepEqual([evening.mode, evening.etaAt], ["NEXT_MORNING", ist(3, 9)]);
  assert.match(evening.headline, /tomorrow morning after 9 AM/);
  const night = promiseNow([closed], [], ist(3, 1))!;
  assert.equal(night.etaAt, ist(3, 9));
  assert.match(night.headline, /this morning after 9 AM/);
  assert.equal(promiseNow([on], [free], ist(2, 22))!.mode, "INSTANT", "both chose to stay on");
  assert.equal(promiseNow([on], [busy], ist(2, 22))!.mode, "NEXT_MORNING");
  assert.equal(nextMorningAt(ist(2, 9)), ist(3, 9));
});

test("at night only a switch turned on since closing counts", () => {
  assert.equal(choseToStay(ist(1, 9), ist(2, 12)), true, "by day the switch decides");
  assert.equal(choseToStay(ist(2, 9), ist(2, 21, 40)), false);
  assert.equal(choseToStay(ist(2, 21, 35), ist(2, 21, 40)), true);
  assert.equal(choseToStay(ist(2, 23, 50), ist(3, 1)), true);
  assert.equal(choseToStay(ist(1, 23, 50), ist(3, 1)), false);
});

test("the time is rounded up, never down", () => {
  assert.deepEqual([31, 30, 46, 60, 61, 75, 91, 120].map(aboutText), ["about 35 minutes", "about 30 minutes", "about 50 minutes", "about 1 hour", "about 1 hour", "about 1 hour 15 minutes", "about 1 hour 30 minutes", "about 2 hours"]);
});

test("the customer is asked again only when it got later", () => {
  const now = ist(2, 12);
  const instant = { mode: "INSTANT" as const, etaAt: now + 30 * MIN };
  const later = { mode: "LATER_TODAY" as const, etaAt: now + 60 * MIN };
  assert.equal(isLater(instant, later), true);
  assert.equal(isLater(later, instant), false);
  assert.equal(isLater(instant, { mode: "INSTANT", etaAt: now + 40 * MIN }), false);
  assert.equal(isLater(later, { mode: "LATER_TODAY", etaAt: now + 80 * MIN }), true);
  assert.equal(isLater(later, { mode: "LATER_TODAY", etaAt: null }), true);
  assert.equal(isLater({ mode: "NEXT_MORNING", etaAt: ist(3, 9) }, { mode: "NEXT_MORNING", etaAt: ist(3, 9) }), false);
});

test("a placed order is moved when its time cannot be kept, not every 15 minutes", () => {
  const t0 = ist(2, 14);
  const held = { mode: "LATER_TODAY" as const, etaAt: t0 + 60 * MIN };
  const moves = [15, 30, 45].map((m) => mustMove(held, { mode: "LATER_TODAY", etaAt: t0 + (m + 60) * MIN }, t0 + m * MIN));
  assert.deepEqual(moves, [false, false, true]);
  assert.equal(mustMove(held, { mode: "NEXT_MORNING", etaAt: ist(3, 9) }, t0), true);
  assert.equal(mustMove({ mode: "NEXT_MORNING", etaAt: ist(3, 9) }, { mode: "INSTANT", etaAt: t0 }, t0), false);
});

test("when stores are offered the order", () => {
  const evening = ist(2, 18);
  assert.deepEqual(offerTimesFor({ promise: { mode: "NEXT_MORNING", etaAt: 1 } }, evening), { offerStartedAt: ist(3, 9), openingAt: ist(3, 9) });
  assert.deepEqual(offerTimesFor({ promise: { mode: "INSTANT", etaAt: 1 } }, ist(2, 22)), { offerStartedAt: ist(2, 22) });
  assert.deepEqual(offerTimesFor({}, ist(2, 22)), { offerStartedAt: ist(3, 9), openingAt: ist(3, 9) }, "without a promise: the shop's hours, as before");
});

test("only a promise this server knows is read, and only the app that shows it gets the new rules", () => {
  for (const bad of [null, "x", {}, { mode: "SOON", etaAt: 5 }]) assert.equal(promiseTimeOf(bad), null);
  assert.deepEqual(promiseTimeOf({ mode: "INSTANT", etaAt: "5" }), { mode: "INSTANT", etaAt: null });
  assert.equal(clientShowsPromise(new Headers()), false);
  assert.equal(clientShowsPromise(new Headers({ "x-glowvai-promise": "1" })), true);
});

test("a store says why it is off; an older app means closed for today", () => {
  const now = ist(2, 13);
  assert.deepEqual(parseOffline(undefined, now), { ok: true, value: { kind: "CLOSED_TODAY", backAt: null, at: now } });
  assert.deepEqual(parseOffline({ kind: "BREAK", backAt: now + 30 * MIN }, now), { ok: true, value: { kind: "BREAK", backAt: now + 30 * MIN, at: now } });
  for (const backAt of [undefined, now, now + 13 * 60 * MIN, "14:00"]) assert.equal(parseOffline({ kind: "BREAK", backAt }, now).ok, false);
  assert.equal(parseOffline({ kind: "LUNCH" }, now).ok, false);
  assert.equal(offlineOf({ isOnline: true, offline: { kind: "BREAK", backAt: now, at: now } }), null);
});

test("when a store that is off is expected back", () => {
  const hours = { openTime: "10:00", isOpenToday: true };
  const at = (kind: string, t: number, backAt: number | null = null) => ({ isOnline: false, offline: { kind, backAt, at: t } });
  assert.equal(expectedBackAt(at("BREAK", ist(2, 13), ist(2, 14)), hours, ist(2, 13, 5)), ist(2, 14));
  assert.equal(expectedBackAt(at("CLOSED_TODAY", ist(2, 13)), hours, ist(2, 15)), null);
  assert.equal(expectedBackAt(at("CLOSED_TODAY", ist(1, 21)), hours, ist(2, 9, 10)), ist(2, 10), "closed yesterday, opens at ten");
  assert.equal(expectedBackAt(at("CLOSED_TODAY", ist(1, 21)), hours, ist(2, 11, 30)), null, "did not open");
  assert.equal(expectedBackAt(at("CLOSED_TODAY", ist(1, 21)), { ...hours, isOpenToday: false }, ist(2, 9, 10)), null);
  assert.equal(expectedBackAt({ isOnline: false }, hours, ist(2, 9, 10)), null, "never said: nothing is promised");
});

test("an accepted order keeps the store open, a night order does not", () => {
  assert.equal(waitsForPickup({ status: "PACKED", vendorAcceptedAt: ist(2, 11) }, ist(2, 12)), true);
  assert.equal(waitsForPickup({ status: "PACKED", vendorAcceptedAt: ist(1, 11) }, ist(2, 12)), false, "a stuck order does not lock the store");
  assert.equal(waitsForPickup({ status: "OUT_FOR_DELIVERY" }, ist(2, 12)), false);
  assert.equal(waitsForPickup({ status: "READY_FOR_PICKUP", openingAt: ist(3, 9) }, ist(2, 23)), false);
  assert.equal(waitsForPickup({ status: "READY_FOR_PICKUP", openingAt: ist(3, 9) }, ist(3, 7, 30)), true);
});

test("the store follows its rider, but never to the customer's door", () => {
  const order = { status: "READY_FOR_PICKUP", deliveryPartnerId: "r1" };
  assert.equal(trackStage({ status: "PACKED" }, false), "WAITING");
  assert.equal(trackStage(order, false), "TO_STORE");
  assert.equal(trackStage({ ...order, riderAtStoreAt: 5 }, false), "AT_STORE");
  assert.equal(trackStage({ ...order, status: "OUT_FOR_DELIVERY" }, false), "TO_CUSTOMER");
  assert.equal(trackStage({ ...order, status: "OUT_FOR_DELIVERY", riderArrivedAt: 5 }, false), "AT_CUSTOMER");
  assert.equal(trackStage({ ...order, status: "DELIVERED" }, false), "DELIVERED");
  assert.equal(trackStage(order, true), "ENDED");
  const p = { lat: 16.50712345, lng: 80.64567891 };
  assert.deepEqual(pointForStore("TO_STORE", p, null), { lat: 16.507, lng: 80.646 });
  assert.deepEqual(pointForStore("TO_CUSTOMER", p, 2), { lat: 16.507, lng: 80.646 });
  for (const [stage, km] of [["TO_CUSTOMER", 0.4], ["TO_CUSTOMER", null], ["AT_CUSTOMER", 2], ["DELIVERED", 2]] as const) assert.equal(pointForStore(stage, p, km), null);
  assert.deepEqual(trackTimes({ vendorAcceptedAt: 1, deliveryPartnerId: "r1", assignedAt: 3 }, false), { acceptedAt: 1, readyAt: null, riderAssignedAt: 3, pickedUpAt: null, deliveredAt: null });
});

test("riders go off at 9:30 pm unless they chose to stay or still carry an order", () => {
  const rider = { online: true, onlineChangedAt: ist(2, 9), open: 0 };
  assert.equal(riderGoesOff(rider, ist(2, 21, 29)), false);
  assert.equal(riderGoesOff(rider, ist(2, 21, 31)), true);
  assert.equal(riderGoesOff({ ...rider, open: 1 }, ist(2, 21, 31)), false);
  assert.equal(riderGoesOff({ ...rider, onlineChangedAt: ist(2, 21, 40) }, ist(2, 22)), false);
  assert.equal(riderGoesOff(rider, ist(3, 1)), false, "after midnight nobody is switched off");
  assert.deepEqual([ist(3, 6, 30), ist(3, 6, 50), ist(3, 11, 59), ist(3, 12)].map(riderReminder), [false, true, true, false]);
});

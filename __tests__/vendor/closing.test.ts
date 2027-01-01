import { test } from "node:test";
import assert from "node:assert/strict";
import { closedSince, closingOf, reminderOf } from "../../lib/vendor/closingRules";

const ist = (day: number, h: number, m = 0) => Date.UTC(2027, 0, day, h, m) - 5.5 * 3_600_000;
const day = { openTime: "10:00", closeTime: "21:00" };
const late = { openTime: "10:00", closeTime: "02:00" };
const on = { isOnline: true, canOperate: true, hours: day, onlineAt: ist(1, 10), orderWaiting: false };

test("the last closing moment, also past midnight", () => {
  assert.equal(closedSince(day, ist(1, 20, 59)), null);
  assert.equal(closedSince(day, ist(1, 21)), ist(1, 21));
  assert.equal(closedSince(day, ist(2, 9, 59)), ist(1, 21));
  assert.equal(closedSince(day, ist(2, 10)), null);
  assert.equal(closedSince(late, ist(2, 1, 59)), null);
  assert.equal(closedSince(late, ist(2, 2, 10)), ist(2, 2));
  assert.equal(closedSince(late, ist(2, 23)), null);
});

test("hours that cannot be read never close a store", () => {
  for (const hours of [{ openTime: "", closeTime: "" }, { openTime: "09:00", closeTime: "09:00" }, { openTime: "9", closeTime: "25:00" }]) assert.equal(closingOf({ ...on, hours }, ist(1, 23)), "NO");
});

test("a store closes at its closing time, not before, and only when it is on and approved", () => {
  assert.equal(closingOf(on, ist(1, 20, 59)), "NO");
  assert.equal(closingOf(on, ist(1, 21, 5)), "CLOSE");
  assert.equal(closingOf({ ...on, onlineAt: 0 }, ist(1, 21, 5)), "CLOSE");
  assert.equal(closingOf({ ...on, isOnline: false }, ist(1, 21, 5)), "NO");
  assert.equal(closingOf({ ...on, canOperate: false }, ist(1, 21, 5)), "NO");
});

test("a store that switches on after closing, or early in the morning, stays on until the next closing", () => {
  const back = { ...on, onlineAt: ist(1, 21, 30) };
  assert.equal(closingOf(back, ist(1, 23)), "NO");
  assert.equal(closingOf(back, ist(2, 8)), "NO");
  assert.equal(closingOf(back, ist(2, 21, 1)), "CLOSE");
  assert.equal(closingOf({ ...on, onlineAt: ist(2, 8, 45) }, ist(2, 9)), "NO");
});

test("an order that waits for the store holds the closing for an hour at most", () => {
  assert.equal(closingOf({ ...on, orderWaiting: true }, ist(1, 21, 15)), "WAIT");
  assert.equal(closingOf({ ...on, orderWaiting: true }, ist(1, 22)), "CLOSE");
});

test("one reminder, from 15 minutes before opening", () => {
  const off = { isOnline: false, canOperate: true, hours: day, isOpenToday: true, autoClosedAt: ist(1, 21, 5) };
  assert.equal(reminderOf(off, ist(1, 22)), "LATER");
  assert.equal(reminderOf(off, ist(2, 9, 30)), "LATER");
  assert.equal(reminderOf(off, ist(2, 9, 45)), "NOW");
  assert.equal(reminderOf(off, ist(2, 11)), "NOW");
  assert.equal(reminderOf({ ...off, isOnline: true }, ist(2, 10)), "NEVER");
  assert.equal(reminderOf({ ...off, isOpenToday: false }, ist(2, 10)), "NEVER");
  assert.equal(reminderOf({ ...off, canOperate: false }, ist(2, 10)), "NEVER");
  assert.equal(reminderOf(off, ist(2, 22)), "NEVER");
});

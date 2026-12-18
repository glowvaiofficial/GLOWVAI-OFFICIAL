import test from "node:test";
import assert from "node:assert/strict";
import { OPEN_REFRESH_MS, expireAtFor, istDay, maskPhone, nextOpen, openDocId } from "../../lib/shop/appOpens";

test("the day is the India date, not the UTC date", () => {
  // 19:00 UTC on 18 Dec is 00:30 on 19 Dec in India.
  assert.equal(istDay(Date.UTC(2026, 11, 18, 19, 0)), "2026-12-19");
  assert.equal(istDay(Date.UTC(2026, 11, 18, 5, 0)), "2026-12-18");
  assert.equal(openDocId("abc", Date.UTC(2026, 11, 18, 5, 0)), "2026-12-18__abc");
});

test("the phone number is cut to its last four digits", () => {
  assert.equal(maskPhone("+919876543210"), "••••3210");
  assert.equal(maskPhone("12"), "");
  assert.equal(maskPhone(null), "");
});

test("the first open of the day starts the record", () => {
  const d = nextOpen(undefined, 1000);
  assert.deepEqual(d, { write: true, firstOpenAt: 1000, lastOpenAt: 1000, opens: 1 });
});

test("a second request within five minutes writes nothing", () => {
  const d = nextOpen({ firstOpenAt: 1000, lastOpenAt: 1000, opens: 1 }, 1000 + OPEN_REFRESH_MS - 1);
  assert.equal(d.write, false);
  assert.equal(d.opens, 1);
});

test("a later open the same day counts again and keeps the first time", () => {
  const d = nextOpen({ firstOpenAt: 1000, lastOpenAt: 1000, opens: 1 }, 1000 + OPEN_REFRESH_MS);
  assert.deepEqual(d, { write: true, firstOpenAt: 1000, lastOpenAt: 1000 + OPEN_REFRESH_MS, opens: 2 });
});

test("records expire after 30 days", () => {
  assert.equal(expireAtFor(0).getTime(), 30 * 24 * 60 * 60 * 1000);
});

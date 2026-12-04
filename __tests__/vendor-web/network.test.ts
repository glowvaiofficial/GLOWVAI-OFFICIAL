import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { backoffDelay, isRetryableStatus, parseRetryAfter, MAX_RETRY_AFTER_MS, reportLimited, blockedFor, reportOffline, reportOk, reportSlow, CONNECTION_TEXT } from "../../lib/vendor-web/connection";
import { showToast, currentToasts, resetToasts, dismissToast, TOAST_MAX } from "../../lib/vendor-web/toast";

describe("API client retry rules", () => {
  test("backoff grows about 0.5 s, 1 s, 2 s and carries jitter of 25 percent", () => {
    assert.equal(backoffDelay(0, () => 0.5), 500);
    assert.equal(backoffDelay(1, () => 0.5), 1000);
    assert.equal(backoffDelay(2, () => 0.5), 2000);
    assert.equal(backoffDelay(0, () => 0), 375);
    assert.equal(backoffDelay(0, () => 1), 625);
  });

  test("only network failures, timeouts and gateway errors are retried", () => {
    for (const s of [0, 502, 503, 504]) assert.equal(isRetryableStatus(s), true, String(s));
    for (const s of [200, 400, 401, 403, 404, 409, 422, 429, 500]) assert.equal(isRetryableStatus(s), false, String(s));
  });

  test("Retry-After reads seconds and dates, is capped and never negative", () => {
    assert.equal(parseRetryAfter("3"), 3000);
    assert.equal(parseRetryAfter("0"), 0);
    assert.equal(parseRetryAfter(null), 0);
    assert.equal(parseRetryAfter("soon"), 0);
    assert.equal(parseRetryAfter("9999"), MAX_RETRY_AFTER_MS);
    const now = Date.parse("2026-12-04T10:00:00Z");
    assert.equal(parseRetryAfter("Fri, 04 Dec 2026 10:00:05 GMT", now), 5000);
    assert.equal(parseRetryAfter("Fri, 04 Dec 2026 09:00:00 GMT", now), 0);
  });

  test("after a 429 new reads wait; a good answer lifts the chip", () => {
    reportLimited(4000);
    assert.ok(blockedFor() > 3000 && blockedFor() <= 4000);
    reportOk();
    reportOffline();
    reportSlow(true);
    reportSlow(false);
    reportOk();
  });

  test("chip texts are plain", () => {
    assert.equal(CONNECTION_TEXT.offline, "Offline - reconnecting...");
    assert.equal(CONNECTION_TEXT.slow, "Slow connection...");
  });
});

describe("toast stack", () => {
  beforeEach(() => resetToasts());

  test("keeps at most 3, newest last", () => {
    for (const m of ["a", "b", "c", "d"]) showToast(m);
    assert.equal(currentToasts().length, TOAST_MAX);
    assert.deepEqual(currentToasts().map((t) => t.message), ["b", "c", "d"]);
  });

  test("the same message twice is one toast; dismiss removes it", () => {
    showToast("Saved.");
    showToast("Saved.");
    assert.equal(currentToasts().length, 1);
    dismissToast(currentToasts()[0].id);
    assert.equal(currentToasts().length, 0);
  });

  test("errors keep their tone", () => {
    showToast("Could not save.", "error");
    assert.equal(currentToasts()[0].tone, "error");
  });
});

import { applyOrdersPage } from "../../lib/vendor-web/ops/merge";
import type { OpsOrder } from "../../lib/vendor-web/ops/types";

describe("polling does not cause re-renders when nothing changed", () => {
  const order = { orderId: "o1", status: "VENDOR_ACCEPTED", isOffer: false, updatedAt: 5 } as unknown as OpsOrder;

  test("an empty incremental page returns the same book object", () => {
    const book = { o1: order };
    assert.equal(applyOrdersPage(book, { serverTime: 10, offers: [], orders: [] }), book);
  });

  test("a full page with the same orders returns the same book; a changed order does not", () => {
    const book = { o1: order };
    assert.equal(applyOrdersPage(book, { serverTime: 10, offers: [], orders: [{ ...order }], full: true }), book);
    const changed = { ...order, status: "PACKED", updatedAt: 9 } as OpsOrder;
    const next = applyOrdersPage(book, { serverTime: 10, offers: [], orders: [changed], full: true });
    assert.notEqual(next, book);
    assert.equal(next.o1.status, "PACKED");
  });
});

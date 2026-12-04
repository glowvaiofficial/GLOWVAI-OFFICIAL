import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { countLabel, formatClock, formatDate, formatDateTime, formatMoney, formatRupees, relativeTime } from "../../lib/vendor-web/ops/time";
import { vendorTitle } from "../../lib/vendor-web/titles";

// 4 Dec 2026, 2:49 pm in India time
const T = Date.UTC(2026, 11, 4, 9, 19);

describe("vendor formatting helpers", () => {
  test("money uses Indian digit grouping and drops .00", () => {
    assert.equal(formatMoney(124500), "₹1,24,500");
    assert.equal(formatMoney(1234567.5), "₹12,34,567.50");
    assert.equal(formatMoney(0), "₹0");
    assert.equal(formatRupees(2246), "₹2,246");
  });

  test("dates and times are in India time, in one style", () => {
    assert.equal(formatDate(T), "4 Dec 2026");
    assert.equal(formatClock(T), "2:49 pm");
    assert.equal(formatDateTime(T), "4 Dec 2026, 2:49 pm");
    assert.equal(formatDate(undefined), "");
    assert.equal(formatDateTime(Number.NaN), "");
  });

  test("relative times read like speech", () => {
    assert.equal(relativeTime(T - 10_000, T), "just now");
    assert.equal(relativeTime(T - 5 * 60_000, T), "5 min ago");
    assert.equal(relativeTime(T - 3 * 3_600_000, T), "3 h ago");
    assert.equal(relativeTime(T - 36 * 3_600_000, T), "yesterday");
    assert.equal(relativeTime(T - 3 * 86_400_000, T), "3 days ago");
    assert.equal(relativeTime(T - 30 * 86_400_000, T), "4 Nov 2026");
  });

  test("counts take the right word", () => {
    assert.equal(countLabel(1, "order"), "1 order");
    assert.equal(countLabel(12000, "order"), "12,000 orders");
  });
});

describe("vendor page titles", () => {
  test("every screen has its own title", () => {
    const paths = ["/vendor/sign-in", "/vendor/home", "/vendor/orders", "/vendor/orders/abc", "/vendor/orders/abc/pack", "/vendor/orders/ready", "/vendor/inventory", "/vendor/inventory/add", "/vendor/earnings", "/vendor/payouts", "/vendor/earnings/tax-documents", "/vendor/analytics", "/vendor/profile", "/vendor/profile/bank", "/vendor/profile/compliance", "/vendor/security", "/vendor/support", "/vendor/later/team", "/vendor/status", "/vendor/onboarding", "/vendor/notifications", "/vendor/product-requests", "/vendor/create-account", "/vendor/verify-email", "/vendor/forgot-password"];
    const seen = new Map<string, string>();
    for (const p of paths) {
      const t = vendorTitle(p);
      assert.ok(t.endsWith("| GlowVai store"), p);
      assert.notEqual(t, "GlowVai store", p);
      seen.set(t, p);
    }
    // Pack and order detail differ; only the later cards and the home alias may share one.
    assert.ok(seen.size >= paths.length - 1);
    assert.equal(vendorTitle("/vendor/orders/"), "Orders | GlowVai store");
    assert.equal(vendorTitle("/vendor/zzz"), "GlowVai store");
  });
});

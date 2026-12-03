import { test } from "node:test";
import assert from "node:assert/strict";
import { groupByDay, linkToScreen, relativeTime, matchesFilter } from "../../glowvai-app/core/notifications/inboxRules";

const NOW = new Date(2026, 11, 3, 15, 0, 0).getTime();

test("deep links map to the right screens", () => {
  assert.deepEqual(linkToScreen({ kind: "order", value: "GV-1" }, "order_cancelled"), { screen: "orders-cancelled", params: { orderId: "GV-1" } });
  assert.deepEqual(linkToScreen({ kind: "order", value: "GV-1" }, "order_rejected"), { screen: "orders-rejected", params: { orderId: "GV-1" } });
  assert.deepEqual(linkToScreen({ kind: "order", value: "GV-1" }, "refund_completed"), { screen: "orders-refund", params: { orderId: "GV-1" } });
  assert.deepEqual(linkToScreen({ kind: "order", value: "GV-1" }, "order_placed"), { screen: "orders-success", params: { orderId: "GV-1" } });
  assert.deepEqual(linkToScreen({ kind: "tracking", value: "GV-1" }, "out_for_delivery"), { screen: "orders-tracking", params: { orderId: "GV-1" } });
  assert.deepEqual(linkToScreen({ kind: "product", value: "p_1" }, "bc_new_items"), { screen: "product-detail", params: { productId: "p_1" } });
  assert.equal(linkToScreen({ kind: "path", value: "//evil.com" }, "bc_promotion"), null);
  assert.equal(linkToScreen({ kind: "path", value: "https://evil.com" }, "bc_promotion"), null);
  assert.equal(linkToScreen({ kind: "order", value: "../x" }, "order_placed"), null);
  assert.equal(linkToScreen(null, "order_placed"), null);
});

test("relative times and day groups", () => {
  assert.equal(relativeTime(NOW - 20_000, NOW), "Just now");
  assert.equal(relativeTime(NOW - 5 * 60_000, NOW), "5 min ago");
  assert.equal(relativeTime(NOW - 2 * 3_600_000, NOW), "2 h ago");
  assert.equal(relativeTime(NOW - 30 * 3_600_000, NOW), "Yesterday");
  const groups = groupByDay([{ createdAt: NOW - 1000 }, { createdAt: NOW - 2000 }, { createdAt: NOW - 86_400_000 }], NOW);
  assert.deepEqual(groups.map((g) => [g.label, g.items.length]), [["Today", 2], ["Yesterday", 1]]);
});

test("filters", () => {
  assert.equal(matchesFilter({ category: "offers" }, "all"), true);
  assert.equal(matchesFilter({ category: "offers" }, "orders"), false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { summariseReviews, titlesFromOrders, vendorReviewView } from "../../lib/vendor/reviews";

const titles = new Map([["serum-a", "Niacinamide Serum"]]);

test("only approved reviews with a 1 to 5 rating are shown", () => {
  assert.equal(vendorReviewView({ status: "PENDING", rating: 5, productId: "serum-a" }, "r1", titles), null);
  assert.equal(vendorReviewView({ status: "REJECTED", rating: 5, productId: "serum-a" }, "r1", titles), null);
  assert.equal(vendorReviewView({ status: "APPROVED", rating: 0, productId: "serum-a" }, "r1", titles), null);
  assert.equal(vendorReviewView({ status: "APPROVED", rating: 6, productId: "serum-a" }, "r1", titles), null);
  assert.ok(vendorReviewView({ status: "APPROVED", rating: 4, productId: "serum-a" }, "r1", titles));
});

test("the view carries the public fields only and tolerates missing ones", () => {
  const v = vendorReviewView({ status: "APPROVED", rating: 4.4, productId: "serum-a", title: " Good ", body: "Nice", displayName: "Asha K", verifiedPurchase: true, createdAtMs: 5, createdBy: "uid-secret", orderId: "GV-1", email: "x@y.z" }, "r1", titles)!;
  assert.deepEqual(v, { reviewId: "r1", productId: "serum-a", productTitle: "Niacinamide Serum", rating: 4, title: "Good", body: "Nice", displayName: "Asha K", verifiedPurchase: true, createdAt: 5 });
  const bare = vendorReviewView({ status: "APPROVED", rating: 5 }, "r2", titles)!;
  assert.equal(bare.displayName, "A GlowVai customer");
  assert.equal(bare.createdAt, 0);
  assert.equal(bare.verifiedPurchase, false);
});

test("an unknown product falls back to a readable name from its id", () => {
  const v = vendorReviewView({ status: "APPROVED", rating: 5, productId: "minimalist--10-niacinamide-face-serum" }, "r", new Map())!;
  assert.equal(v.productTitle, "minimalist 10 niacinamide face serum");
});

test("summary: count, one-decimal average and the spread", () => {
  assert.deepEqual(summariseReviews([]), { count: 0, average: 0, distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 } });
  const s = summariseReviews([{ rating: 5 }, { rating: 4 }, { rating: 4 }]);
  assert.equal(s.count, 3);
  assert.equal(s.average, 4.3);
  assert.deepEqual(s.distribution, { "1": 0, "2": 0, "3": 0, "4": 2, "5": 1 });
});

test("product titles come from the order lines, first one wins, blanks are skipped", () => {
  const m = titlesFromOrders([{ items: [{ productId: "a", title: "A one" }, { productId: "b", title: "" }, null] }, { items: [{ productId: "a", title: "A two" }] }]);
  assert.equal(m.get("a"), "A one");
  assert.equal(m.has("b"), false);
});

test("order lines that name the product as productName are read too", () => {
  const m = titlesFromOrders([{ items: [{ productId: "p", productName: "Cleanser" }] }]);
  assert.equal(m.get("p"), "Cleanser");
});

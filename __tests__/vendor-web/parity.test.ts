import { test } from "node:test";
import assert from "node:assert/strict";
import { orderAlerts } from "../../lib/vendor-web/ops/orderAlerts";
import { matchesCatalogueSearch, toCatalogueProduct } from "../../lib/vendor-web/ops/catalogue";
import type { OpsOrder } from "../../lib/vendor-web/ops/types";

const order = (p: Partial<OpsOrder>): OpsOrder =>
  ({ orderId: "O1", reference: "GV-1", status: "VENDOR_ACCEPTED", isOffer: false, cancelled: false, placedAt: 1000, updatedAt: 1000, ...p }) as OpsOrder;

test("alerts are built from real order events, newest first", () => {
  const list = orderAlerts([
    order({ orderId: "A", reference: "GV-A", isOffer: true, status: "PLACED", placedAt: 5000 }),
    order({ orderId: "B", reference: "GV-B", acceptedAt: 2000, packedAt: 3000, status: "PACKED" }),
    order({ orderId: "C", reference: "GV-C", status: "DELIVERED", acceptedAt: 100, updatedAt: 4000 }),
    order({ orderId: "D", reference: "GV-D", status: "CANCELLED", cancelled: true, updatedAt: 6000 }),
  ]);
  assert.deepEqual(
    list.map((a) => a.title),
    ["GV-D was cancelled", "New order offer GV-A", "GV-C delivered", "GV-B packed", "You accepted GV-B", "You accepted GV-C"],
  );
});

test("no orders means no alerts", () => {
  assert.deepEqual(orderAlerts([]), []);
});

test("a catalogue document becomes a product; one without a name is dropped", () => {
  const p = toCatalogueProduct("projects/x/databases/(default)/documents/products/minimalist--serum", {
    productName: { stringValue: "10% Niacinamide Serum" },
    brandName: { stringValue: "Minimalist" },
    category: { stringValue: "Serums" },
    brandPrice: { integerValue: "599" },
    pictures: { arrayValue: { values: [{ stringValue: "http://insecure/x.png" }, { stringValue: "https://cdn/x.png" }] } },
  });
  assert.equal(p?.id, "minimalist--serum");
  assert.equal(p?.price, 599);
  assert.equal(p?.picture, "https://cdn/x.png");
  assert.equal(toCatalogueProduct("x/y", { brandName: { stringValue: "B" } }), null);
});

test("catalogue search matches name, brand, id and category, ignoring case", () => {
  const p = { id: "abc-1", productName: "Gel Cleanser", brandName: "Cetaphil", category: "Cleansers" };
  assert.ok(matchesCatalogueSearch(p, "CETA"));
  assert.ok(matchesCatalogueSearch(p, "cleanser"));
  assert.ok(matchesCatalogueSearch(p, "abc"));
  assert.ok(matchesCatalogueSearch(p, "  "));
  assert.ok(!matchesCatalogueSearch(p, "serum"));
});

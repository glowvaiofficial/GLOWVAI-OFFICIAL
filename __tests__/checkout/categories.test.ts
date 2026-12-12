import test from "node:test";
import assert from "node:assert/strict";
import { checkProductCategory, cleanCategories, DEFAULT_CATEGORIES } from "../../lib/shop/categories";

test("no document gives the default tree with the five original ids", () => {
  assert.deepEqual(cleanCategories(null).map((c) => c.id), ["Serums", "Cleansers", "Moisturizers", "Suncare", "Treatments"]);
  assert.ok(DEFAULT_CATEGORIES.every((c) => c.subcategories.length >= 4));
});
test("malformed entries and duplicates are dropped, labels trimmed", () => {
  const t = cleanCategories({ categories: [{ id: "Lips", label: "  Lips  ", subcategories: [{ id: "lipstick", label: "Lipstick" }, { id: "LIPSTICK", label: "dup" }, { id: "1bad", label: "x" }] }, { id: "Lips", label: "again" }, { id: "", label: "x" }, "junk"] });
  assert.equal(t.length, 1);
  assert.equal(t[0].label, "Lips");
  assert.deepEqual(t[0].subcategories, [{ id: "lipstick", label: "Lipstick" }]);
});
test("an empty list falls back to the default tree", () => {
  assert.equal(cleanCategories({ categories: [] }).length, 5);
});
test("product category check", () => {
  const t = cleanCategories(null);
  assert.equal(checkProductCategory(t, "Serums", "retinol").ok, true);
  assert.equal(checkProductCategory(t, "Serums", "").ok, true);
  assert.equal(checkProductCategory(t, "Serums", "face-wash").ok, false);
  assert.equal(checkProductCategory(t, "Nope", "").ok, false);
});

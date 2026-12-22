import { test } from "node:test";
import assert from "node:assert/strict";
import { uniqueSize, sizeFromLabelled, sizeFromShopifyProduct, sizeFromHtml, parseRobots, localSize } from "../pack-size-sources.mjs";

test("uniqueSize: one size, or none when they disagree", () => {
  assert.equal(uniqueSize(["Serum 30ml", "30 ML"]), "30 ml");
  assert.equal(uniqueSize(["30 ml", "50 ml"]), "");
  assert.equal(uniqueSize(["Red"]), "");
});
test("sizeFromLabelled reads Net Quantity lines", () => {
  assert.equal(sizeFromLabelled("<p>Net Quantity: 50 g</p><p>Made in India</p>"), "50 g");
  assert.equal(sizeFromLabelled("<li>Volume - 1 L</li>"), "1 l");
  assert.equal(sizeFromLabelled("Net Qty: 30 ml. Size: 50 ml"), "");
});
test("sizeFromShopifyProduct: variants, title, body; ambiguous is null", () => {
  assert.deepEqual(sizeFromShopifyProduct({ title: "A", options: [{ values: ["30 ml"] }], variants: [{ title: "30 ml" }] }), { volume: "30 ml", source: "variants" });
  assert.equal(sizeFromShopifyProduct({ title: "A", options: [{ values: ["30 ml", "50 ml"] }], variants: [] }), null);
  assert.deepEqual(sizeFromShopifyProduct({ title: "Gel 100ml.", variants: [{ title: "Default Title" }] }), { volume: "100 ml", source: "title" });
  assert.deepEqual(sizeFromShopifyProduct({ title: "Gel", body_html: "<p>Net Content: 75 g</p>", variants: [] }), { volume: "75 g", source: "description" });
  assert.equal(sizeFromShopifyProduct({ title: "Gel", variants: [] }), null);
});
test("sizeFromHtml: JSON-LD then labelled text", () => {
  const ld = `<script type="application/ld+json">{"@type":"Product","name":"X","size":"200 ml"}</script>`;
  assert.deepEqual(sizeFromHtml(ld), { volume: "200 ml", source: "json-ld" });
  assert.deepEqual(sizeFromHtml("<div>Net weight: 20 g</div>"), { volume: "20 g", source: "page-label" });
  assert.equal(sizeFromHtml("<div>nothing</div>"), null);
});
test("parseRobots honours Disallow for *", () => {
  const ok = parseRobots("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /cart\nDisallow: /*?q=\n");
  assert.equal(ok("/products/x"), true);
  assert.equal(ok("/cart/add"), false);
  assert.equal(ok("/collections/a?q=1"), false);
});
test("localSize matches by host and handle, and Myntra by id", () => {
  const feeds = { shop: new Map([["brand.com|serum", { title: "Serum", options: [{ values: ["30 ml"] }], variants: [] }]]), myntra: new Map([["123456", { productName: "Lip Balm 4g" }]]) };
  assert.equal(localSize({ importMeta: { sourceUrl: "https://www.brand.com/products/serum" } }, feeds).volume, "30 ml");
  assert.equal(localSize({ importMeta: { sourceUrl: "https://www.myntra.com/lip-balm/x/123456/buy" } }, feeds).volume, "4 g");
  assert.equal(localSize({ importMeta: { sourceUrl: "https://brand.com/products/other" } }, feeds), null);
});

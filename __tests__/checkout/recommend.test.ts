import test from "node:test";
import assert from "node:assert/strict";
import { RECO_MAX_ITEMS, cleanTags, readAttributes, recommend, type RecoProduct } from "../../lib/shop/recommend/rules";

const P = (id: string, over: Partial<RecoProduct> = {}): RecoProduct => ({
  id, name: id, brand: "B", imageUrl: "", unitPrice: 300, originalPrice: 300, published: true, stock: null, ...over,
});
const none = { liked: new Set<string>(), disliked: new Set<string>() };
const oily = { skinType: "Oily", concerns: ["acne"] };

test("better matches rank first, reasons are plain words", () => {
  const products = [
    P("plain"),
    P("match", { attributes: { skinTypes: ["oily"], concerns: ["acne"], keyIngredients: ["niacinamide"], avoidFor: [] } }),
    P("half", { attributes: { skinTypes: ["oily"], concerns: [], keyIngredients: [], avoidFor: [] } }),
  ];
  const r = recommend({ profile: oily, feedback: none, products });
  assert.equal(r.basis, "profile");
  assert.deepEqual(r.items.map((i) => i.productId).slice(0, 2), ["match", "half"]);
  assert.ok(r.items[0].reasons.some((x) => /may suit your oily skin/i.test(x)));
  assert.ok(r.items[0].reasons.some((x) => /niacinamide/i.test(x)));
});
test("falls back to catalogue text fields when attributes are missing", () => {
  const r = recommend({ profile: oily, feedback: none, products: [P("a"), P("b", { skinType: "Oily, Combination", concerns: "Acne, Oil" })] });
  assert.equal(r.items[0].productId, "b");
});
test("disliked never shown; unpublished and out of stock excluded", () => {
  const r = recommend({
    profile: oily,
    feedback: { liked: new Set(), disliked: new Set(["bad"]) },
    products: [P("bad", { skinType: "oily" }), P("hidden", { published: false }), P("out", { stock: 0 }), P("ok")],
  });
  assert.deepEqual(r.items.map((i) => i.productId), ["ok"]);
  const pop = recommend({ feedback: { liked: new Set(), disliked: new Set(["bad"]) }, products: [P("bad"), P("ok")] });
  assert.deepEqual(pop.items.map((i) => i.productId), ["ok"]);
});
test("over budget is demoted, not hidden", () => {
  const attrs = { skinTypes: ["oily"], concerns: ["acne"], keyIngredients: [], avoidFor: [] };
  const r = recommend({ profile: { ...oily, budgetMax: 400 }, feedback: none, products: [P("dear", { unitPrice: 1500, attributes: attrs }), P("cheap", { unitPrice: 350, attributes: attrs })] });
  assert.deepEqual(r.items.map((i) => i.productId), ["cheap", "dear"]);
  assert.ok(r.items[1].reasons.includes("Above your budget"));
});
test("no profile gives the popular list, never empty when the catalogue has products", () => {
  const r = recommend({ feedback: none, products: [P("a", { popularity: 1 }), P("b", { popularity: 9 })] });
  assert.equal(r.basis, "popular");
  assert.deepEqual(r.items.map((i) => i.productId), ["b", "a"]);
  const empty = recommend({ profile: { skinType: "", concerns: [] }, feedback: none, products: [P("a")] });
  assert.equal(empty.items.length, 1);
});
test("profile that matches nothing still returns items", () => {
  const r = recommend({ profile: { skinType: "dry" }, feedback: none, products: [P("a"), P("b")] });
  assert.equal(r.items.length, 2);
});
test("scan counts change the basis and lift blemish products", () => {
  const acneP = P("acneP", { attributes: { skinTypes: [], concerns: ["acne"], keyIngredients: ["salicylic acid"], avoidFor: [] } });
  const r = recommend({ profile: { skinType: "normal" }, scan: { acne: 6, blackhead: 0 }, feedback: none, products: [P("x"), acneP] });
  assert.equal(r.basis, "profile+scan");
  assert.equal(r.items[0].productId, "acneP");
});
test("avoidFor the stated skin type removes the product; deterministic; max 20", () => {
  const products = Array.from({ length: 30 }, (_, i) => P("p" + String(i).padStart(2, "0")));
  products.push(P("avoid", { attributes: { skinTypes: [], concerns: [], keyIngredients: [], avoidFor: ["oily"] } }));
  const a = recommend({ profile: oily, feedback: none, products });
  const b = recommend({ profile: oily, feedback: none, products: [...products].reverse() });
  assert.equal(a.items.length, RECO_MAX_ITEMS);
  assert.ok(!a.items.some((i) => i.productId === "avoid"));
  assert.deepEqual(a.items.map((i) => i.productId), b.items.map((i) => i.productId));
});
test("reasons contain no medical claims", () => {
  const r = recommend({
    profile: { skinType: "oily", concerns: ["acne", "sensitivity"], budgetMax: 100 },
    scan: { acne: 12, blackhead: 5 },
    feedback: { liked: new Set(["a"]), disliked: new Set() },
    products: [P("a", { attributes: { skinTypes: ["oily"], concerns: ["acne", "pores"], keyIngredients: ["niacinamide", "salicylic acid"], avoidFor: [], fragranceFree: true, spf: 30 }, category: "Suncare" })],
  });
  const all = r.items.flatMap((i) => i.reasons).join(" | ");
  assert.ok(all.length > 0);
  assert.doesNotMatch(all, /diagnos|cure|treat|heal|disease|prescri|clinical|guarantee/i);
});
test("tag cleaning and defensive attribute reads", () => {
  assert.deepEqual(cleanTags(" Oily, DRY ,oily,"), ["oily", "dry"]);
  assert.equal(cleanTags(Array.from({ length: 20 }, (_, i) => "t" + i)).length, 12);
  assert.deepEqual(cleanTags(["x".repeat(41)]), []);
  assert.deepEqual(readAttributes(null), { skinTypes: [], concerns: [], keyIngredients: [], avoidFor: [] });
  assert.equal(readAttributes({ spf: 30, fragranceFree: true }).spf, 30);
  assert.equal(readAttributes({ spf: "x" }).spf, undefined);
});

test("purchased adds a plain 'Bought before' reason without changing order or hiding anything", () => {
  const attrs = { skinTypes: ["oily"], concerns: ["acne"], keyIngredients: [], avoidFor: [] };
  const products = [P("a", { attributes: attrs }), P("b", { attributes: attrs }), P("c")];
  const base = recommend({ profile: oily, feedback: none, products });
  const withBought = recommend({ profile: oily, feedback: { ...none, purchased: new Set(["b", "c"]) }, products });
  assert.deepEqual(withBought.items.map((i) => i.productId), base.items.map((i) => i.productId));
  assert.deepEqual(withBought.items.map((i) => i.score), base.items.map((i) => i.score));
  assert.equal(withBought.basis, base.basis);
  assert.equal(withBought.items.find((i) => i.productId === "b")!.reasons[0], "Bought before");
  assert.ok(withBought.items.every((i) => i.reasons.length <= 3));
  assert.ok(!withBought.items.find((i) => i.productId === "a")!.reasons.includes("Bought before"));
});
test("purchased reason also shows on the popular list; a purchased product that is disliked stays hidden", () => {
  const r = recommend({ feedback: { liked: new Set(), disliked: new Set(["x"]), purchased: new Set(["x", "y"]) }, products: [P("x"), P("y")] });
  assert.deepEqual(r.items.map((i) => i.productId), ["y"]);
  assert.equal(r.items[0].reasons[0], "Bought before");
});

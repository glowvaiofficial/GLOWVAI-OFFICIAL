import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { catalogMatchKey, gtinCheckDigitValid, normalizeBarcode, normalizeSize } from "../../lib/catalog/matchKey";
import { classifyMatch, nameSimilarity, type ExistingProduct } from "../../lib/catalog/findMatches";

const key = (brand: string, name: string, variant = "", size = "") => catalogMatchKey({ brand, name, variant, size });

describe("sizes and units", () => {
  test("150 ml = 150ml = 0.15 l = 150 ML", () => {
    for (const s of ["150 ml", "150ml", "0.15 l", "0.15 Litre", "150 ML", "150 Millilitres"]) assert.equal(normalizeSize(s), "150ml", s);
  });
  test("gm / g / grams / kg", () => {
    for (const s of ["100 gm", "100g", "100 Grams", "0.1 kg"]) assert.equal(normalizeSize(s), "100g", s);
  });
  test("Indian number formats", () => {
    assert.equal(normalizeSize("1,000 ml"), "1000ml");
    assert.equal(normalizeSize("1,00,000 g"), "100000g");
    assert.equal(normalizeSize("1.5 L"), "1500ml");
  });
  test("size written inside the name counts as the size", () => {
    assert.equal(key("Lakme", "Sun Expert SPF 50 Gel 50 ml"), key("Lakme", "Sun Expert SPF 50 Gel", "", "50ml"));
  });
});

describe("match key", () => {
  test("case, spacing, punctuation, apostrophes and filler do not matter", () => {
    assert.equal(key("L'Oreal Paris", "The Vitamin-C Serum!", "", "30 ml"), key("loreal paris", "  vitamin c   serum", "", "30ML"));
    assert.equal(key("Minimalist", "Salicylic Acid 2% & Niacinamide", "", "30ml"), key("MINIMALIST", "Salicylic Acid 2% and Niacinamide", "", "0.03 l"));
  });
  test("different size gives a different key", () => assert.notEqual(key("A", "Serum", "", "30ml"), key("A", "Serum", "", "50ml")));
  test("different shade gives a different key", () => assert.notEqual(key("A", "Lipstick", "Shade 02"), key("A", "Lipstick", "Shade 03")));
  test("'Shade 02' = 'No. 02' = '02'", () => {
    assert.equal(key("A", "Lipstick", "Shade 02"), key("A", "Lipstick", "No. 02"));
    assert.equal(key("A", "Lipstick", "02"), key("A", "Lipstick", "Shade 02"));
  });
  test("different brand gives a different key", () => assert.notEqual(key("A", "Serum"), key("B", "Serum")));
  test("pack of 2 is not the single product", () => assert.notEqual(key("A", "Soap"), key("A", "Soap pack of 2")));
});

describe("barcode", () => {
  test("digits only, lengths 8/12/13/14", () => {
    assert.equal(normalizeBarcode("8901234567890"), "8901234567890");
    assert.equal(normalizeBarcode(" 8901-2345 67890 "), "8901234567890");
    assert.equal(normalizeBarcode("12345678"), "12345678");
    assert.equal(normalizeBarcode("123456789012"), "123456789012");
    assert.equal(normalizeBarcode("12345678901234"), "12345678901234");
  });
  test("bad length or letters are refused", () => {
    for (const v of ["1234567", "123456789", "1234567890123456", "89012345A7890", "", null, undefined, {}]) assert.equal(normalizeBarcode(v), null, String(v));
  });
  test("optional check digit", () => {
    assert.ok(gtinCheckDigitValid("4006381333931"));
    assert.ok(!gtinCheckDigitValid("4006381333932"));
    assert.equal(normalizeBarcode("4006381333932", { strict: true }), null);
    assert.equal(normalizeBarcode("4006381333931", { strict: true }), "4006381333931");
  });
});

const P = (id: string, brand: string, name: string, extra: Partial<ExistingProduct> = {}): ExistingProduct => ({ id, brand, name, ...extra });

describe("classifyMatch", () => {
  const catalogue = [
    P("p1", "Lakme", "Sun Expert Gel", { size: "50 ml", barcode: "8901234567890" }),
    P("p2", "Lakme", "Absolute Lipstick", { variant: "Shade 02" }),
    P("p3", "Cetaphil", "Gentle Cleanser", { variants: [{ id: "v50", label: "50 ml" }, { id: "v125", label: "125 ml" }] }),
  ];
  test("barcode equal => exact, even if the name differs", () => {
    const r = classifyMatch({ brand: "Lakme", name: "Totally different words", barcode: "8901234567890" }, catalogue);
    assert.equal(r.kind, "exact");
    assert.equal(r.product?.id, "p1");
  });
  test("key equal => exact (0.05 l vs 50ml)", () => {
    const r = classifyMatch({ brand: "LAKME", name: "sun expert gel", size: "0.05 L" }, catalogue);
    assert.equal(r.kind, "exact");
    assert.equal(r.product?.id, "p1");
  });
  test("different size => separate product (none)", () => {
    assert.equal(classifyMatch({ brand: "Lakme", name: "Sun Expert Gel", size: "100 ml" }, catalogue).kind, "none");
  });
  test("different shade => separate product (none)", () => {
    assert.equal(classifyMatch({ brand: "Lakme", name: "Absolute Lipstick", variant: "Shade 03" }, catalogue).kind, "none");
  });
  test("same shade => exact", () => assert.equal(classifyMatch({ brand: "Lakme", name: "Absolute Lipstick", variant: "02" }, catalogue).kind, "exact"));
  test("size unknown on one side => possible, never exact", () => {
    const r = classifyMatch({ brand: "Lakme", name: "Sun Expert Gel" }, catalogue);
    assert.equal(r.kind, "possible");
    assert.equal(r.product?.id, "p1");
  });
  test("similar name, same brand => possible", () => {
    assert.equal(classifyMatch({ brand: "Lakme", name: "Sun Expert SPF Gel", size: "50ml" }, catalogue).kind, "possible");
  });
  test("different brand never matches", () => assert.equal(classifyMatch({ brand: "Maybelline", name: "Sun Expert Gel", size: "50ml" }, catalogue).kind, "none"));
  test("dissimilar name, same brand => none", () => assert.equal(classifyMatch({ brand: "Lakme", name: "Eyeliner Pencil", size: "5 g" }, catalogue).kind, "none"));
  test("an option of a product with options matches exactly and names the option", () => {
    const r = classifyMatch({ brand: "Cetaphil", name: "Gentle Cleanser", size: "125ml" }, catalogue);
    assert.equal(r.kind, "exact");
    assert.equal(r.variantId, "v125");
    assert.equal(classifyMatch({ brand: "Cetaphil", name: "Gentle Cleanser", size: "250ml" }, catalogue).kind, "none");
  });
  test("two different barcodes are two different packs: not auto-merged", () => {
    const r = classifyMatch({ brand: "Lakme", name: "Sun Expert Gel", size: "50ml", barcode: "8909999999993" }, catalogue);
    assert.notEqual(r.kind, "exact");
  });
  test("empty catalogue => none", () => assert.deepEqual(classifyMatch({ brand: "A", name: "B" }, []), { kind: "none", candidates: [] }));
  test("nameSimilarity is order free and 0..1", () => {
    assert.equal(nameSimilarity("Vitamin C Serum", "serum vitamin c"), 1);
    assert.ok(nameSimilarity("Vitamin C Serum", "Aloe Gel") < 0.2);
  });
});

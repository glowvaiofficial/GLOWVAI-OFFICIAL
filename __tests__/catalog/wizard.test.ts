// Stage 5 (shop side): wizard options, find-image, image upload and the extended product request.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATTRIBUTE_OPTIONS, STATIC_CATEGORIES, mergeAdminTree, parseAttributes } from "../../lib/catalog/options";
import { distinctBrands, cachedBrands, resetBrandCache, BRAND_CACHE_MS } from "../../lib/catalog/brands";
import { findImages, glowvaiCatalogueSource } from "../../lib/catalog/imageSources";
import { DAILY_UPLOAD_CAP, MAX_IMAGE_BYTES, chunkBytes, imageUrlOf, isOwnImageUrl, parseImageUpload, sniffImage } from "../../lib/catalog/imageUpload";
import { parseProductRequest, pictureUrlAllowed, toRequestView } from "../../lib/vendor/productRequests";
import { catalogMatchKey, normalizeBrand } from "../../lib/catalog/matchKey";
import type { CatalogReader, Row } from "../../lib/catalog/service";

type Doc = Record<string, unknown>;

describe("options module", () => {
  test("categories and subcategories are the owner's lists", () => {
    assert.deepEqual(STATIC_CATEGORIES.map((c) => c.name), ["Skincare", "Cosmetics", "Haircare", "Body Care", "Fragrances", "Personal Care"]);
    const subs = (n: string) => STATIC_CATEGORIES.find((c) => c.name === n)!.subcategories.map((s) => s.name);
    assert.deepEqual(subs("Skincare"), ["Face Wash", "Cleanser", "Moisturizer", "Sunscreen", "Serum", "Toner", "Face Mask", "Acne Care", "Eye Cream", "Lip Care", "Exfoliator"]);
    assert.deepEqual(subs("Cosmetics"), ["Foundation", "Concealer", "Primer", "Compact Powder", "Lipstick", "Lip Gloss", "Mascara", "Eyeliner", "Kajal", "Blush", "Highlighter", "Eyeshadow", "Setting Spray", "Makeup Remover"]);
    for (const n of ["Haircare", "Body Care", "Fragrances", "Personal Care"]) assert.deepEqual(subs(n), []);
    assert.equal(STATIC_CATEGORIES[3].id, "body-care");
  });
  test("attribute lists are exact", () => {
    assert.deepEqual(ATTRIBUTE_OPTIONS.skincare.skinTypes, ["Normal", "Oily", "Dry", "Combination", "Sensitive", "All Skin Types"]);
    assert.deepEqual(ATTRIBUTE_OPTIONS.skincare.concerns, ["Acne", "Dark Spots", "Pigmentation", "Dryness", "Dullness", "Uneven Skin Tone", "Oil Control", "Hydration", "Sun Protection"]);
    assert.deepEqual(ATTRIBUTE_OPTIONS.skincare.ingredientTags, ["Niacinamide", "Hyaluronic Acid", "Vitamin C", "Salicylic Acid", "Retinol", "Ceramides", "Glycolic Acid", "Aloe Vera", "Vitamin E", "Zinc", "Peptides"]);
    assert.deepEqual(ATTRIBUTE_OPTIONS.cosmetics.finish, ["Matte", "Glossy", "Natural", "Dewy", "Satin"]);
    assert.deepEqual(ATTRIBUTE_OPTIONS.cosmetics.coverage, ["Light", "Medium", "Full"]);
    assert.deepEqual(ATTRIBUTE_OPTIONS.cosmetics.compatibility, ["Oily", "Dry", "Combination", "Sensitive", "All Skin Types"]);
  });
  test("admin tree only adds subcategories to a matching category", () => {
    const m = mergeAdminTree([{ id: "Skincare", label: "Skincare", subcategories: [{ id: "x", label: "Face Wash" }, { id: "y", label: "Lip Balm Tint" }] }, { id: "Serums", label: "Serums", subcategories: [] }]);
    assert.equal(m.length, 6);
    assert.ok(m[0].subcategories.some((s) => s.name === "Lip Balm Tint"));
    assert.equal(m[0].subcategories.filter((s) => s.name === "Face Wash").length, 1);
    assert.equal(STATIC_CATEGORIES[0].subcategories.length, 11); // static not mutated
    assert.equal(mergeAdminTree(null).length, 6);
  });
  test("brands: distinct, sorted, capped, cached 5 minutes", async () => {
    assert.deepEqual(distinctBrands(["Plum", "plum", " Minimalist ", "", 3, "Cetaphil"]), ["Cetaphil", "Minimalist", "Plum"]);
    assert.equal(distinctBrands(Array.from({ length: 700 }, (_, i) => `Brand ${i}`)).length, 500);
    resetBrandCache();
    let loads = 0;
    const load = async () => { loads++; return ["Bb", "Aa"]; };
    assert.deepEqual(await cachedBrands(load, 1000), ["Aa", "Bb"]);
    await cachedBrands(load, 1000 + BRAND_CACHE_MS - 1);
    assert.equal(loads, 1);
    await cachedBrands(load, 1000 + BRAND_CACHE_MS + 1);
    assert.equal(loads, 2);
    resetBrandCache();
  });
});

class Fake {
  products = new Map<string, Doc>();
  add(id: string, d: Doc) {
    this.products.set(id, { status: "PUBLISHED", productName: d.name, ...d, matchKey: catalogMatchKey({ brand: d.brand, name: d.name, variant: d.variant, size: d.size }), brandKey: normalizeBrand(d.brand) });
  }
  reader(): CatalogReader {
    const rows = (f: (d: Doc) => boolean): Row[] => [...this.products].filter(([, d]) => f(d)).map(([id, data]) => ({ id, data }));
    return { byBarcode: async () => [], byMatchKey: async () => [], byBrand: async (bk) => rows((d) => d.brandKey === bk) };
  }
}
const PIC = "https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg";

describe("find-image (glowvai-catalogue)", () => {
  const f = new Fake();
  f.add("p150", { brand: "Minimalist", name: "Vitamin C Serum", size: "30 ml", pictures: [PIC] });
  f.add("p50", { brand: "Minimalist", name: "Vitamin C Serum", size: "50 ml", pictures: ["https://images.unsplash.com/b.jpg"] });
  f.add("pend", { brand: "Minimalist", name: "Vitamin C Serum", size: "30 ml", approvalStatus: "PENDING", pictures: ["https://images.unsplash.com/c.jpg"] });
  f.add("draft", { brand: "Minimalist", name: "Vitamin C Serum", size: "30 ml", status: "DRAFT", pictures: ["https://images.unsplash.com/d.jpg"] });
  f.add("other", { brand: "Plum", name: "Vitamin C Serum", size: "30 ml", pictures: ["https://images.unsplash.com/e.jpg"] });
  f.add("shade2", { brand: "Lakme", name: "Lipstick", variant: "Shade 02", pictures: ["https://images.unsplash.com/f.jpg"] });
  f.add("data", { brand: "Cetaphil", name: "Gentle Cleanser", pictures: ["data:image/png;base64,AAAA", "http://insecure.example/x.jpg"] });
  const src = glowvaiCatalogueSource(f.reader());

  test("matches brand + name, never another size, status, brand or non-public picture", async () => {
    const r = await findImages([src], { brand: "minimalist", name: "Vitamin C Serum", size: "30ml" });
    assert.deepEqual(r.map((x) => x.productId), ["p150"]);
    assert.equal(r[0].source, "glowvai-catalogue");
    assert.equal(r[0].url, PIC);
    assert.ok(r[0].label.includes("Minimalist"));
  });
  test("a different size gives the other product only; no size given returns both", async () => {
    assert.deepEqual((await findImages([src], { brand: "Minimalist", name: "Vitamin C Serum", size: "50 ml" })).map((x) => x.productId), ["p50"]);
    assert.equal((await findImages([src], { brand: "Minimalist", name: "Vitamin C Serum" })).length, 2);
  });
  test("variant must not clearly differ", async () => {
    assert.equal((await findImages([src], { brand: "Lakme", name: "Lipstick", variant: "Shade 03" })).length, 0);
    assert.equal((await findImages([src], { brand: "Lakme", name: "Lipstick", variant: "02" })).length, 1);
  });
  test("no match, unknown brand, data/insecure pictures: empty list", async () => {
    assert.deepEqual(await findImages([src], { brand: "Minimalist", name: "Totally Different Thing" }), []);
    assert.deepEqual(await findImages([src], { brand: "Nobody", name: "Vitamin C Serum" }), []);
    assert.deepEqual(await findImages([src], { brand: "Cetaphil", name: "Gentle Cleanser" }), []);
  });
  test("at most 6, de-duplicated, a throwing source is skipped", async () => {
    const many = { id: "m", search: async () => Array.from({ length: 10 }, (_, i) => ({ id: String(i), url: `https://images.unsplash.com/${i % 8}.jpg`, source: "m", productId: "p", label: "l" })) };
    const bad = { id: "bad", search: async () => { throw new Error("x"); } };
    assert.equal((await findImages([bad, many], { brand: "a", name: "b" })).length, 6);
  });
});

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 1)]);
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 2)]);
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(50)]);

describe("image upload validation", () => {
  test("accepts real JPEG, PNG and WebP", () => {
    for (const [b, m] of [[png, "image/png"], [jpg, "image/jpeg"], [webp, "image/webp"]] as const) {
      const r = parseImageUpload({ image: b.toString("base64") });
      assert.ok(r.ok && r.value.mime === m, m);
    }
    assert.ok(parseImageUpload({ image: `data:image/png;base64,${png.toString("base64")}` }).ok);
  });
  test("rejects a wrong declared type, other formats, text and bad base64 by magic bytes", () => {
    assert.ok(!parseImageUpload({ image: png.toString("base64"), mime: "image/jpeg" }).ok);
    assert.ok(!parseImageUpload({ image: Buffer.from("<svg onload=alert(1)></svg>").toString("base64"), mime: "image/png" }).ok);
    assert.ok(!parseImageUpload({ image: Buffer.from("%PDF-1.4 hello").toString("base64") }).ok);
    assert.ok(!parseImageUpload({ image: Buffer.from("GIF89a....").toString("base64") }).ok);
    assert.ok(!parseImageUpload({ image: "not base64 !!" }).ok);
    assert.ok(!parseImageUpload({ image: "" }).ok);
    assert.ok(!parseImageUpload(null).ok);
    assert.equal(sniffImage(Buffer.from("hello")), null);
  });
  test("size limit: 1.5 MB decoded", () => {
    const ok = Buffer.concat([jpg, Buffer.alloc(MAX_IMAGE_BYTES - jpg.length)]);
    assert.ok(parseImageUpload({ image: ok.toString("base64") }).ok);
    const big = Buffer.concat([jpg, Buffer.alloc(MAX_IMAGE_BYTES - jpg.length + 1)]);
    assert.ok(!parseImageUpload({ image: big.toString("base64") }).ok);
  });
  test("chunks fit a Firestore document and rebuild the bytes; url only from our id path", () => {
    const b = Buffer.concat([jpg, Buffer.alloc(MAX_IMAGE_BYTES - jpg.length, 7)]);
    const parts = chunkBytes(b);
    assert.ok(parts.length <= 3 && parts.every((p) => p.length <= 700_000));
    assert.ok(Buffer.concat(parts).equals(b));
    const url = imageUrlOf("a".repeat(24));
    assert.ok(isOwnImageUrl(url) && pictureUrlAllowed(url));
    for (const bad of [`${url}?x=1`, url.replace("https", "http"), "https://evil.example/api/shop/catalog-image/" + "a".repeat(24), "https://glowvai.in/api/shop/catalog-image/short", "https://glowvai.in/api/shop/layout-image/" + "a".repeat(24), "https://glowvai.in:8443/api/shop/catalog-image/" + "a".repeat(24), "https://glowvai.in/api/shop/catalog-image/" + "a".repeat(24) + "/x"]) assert.ok(!pictureUrlAllowed(bad), bad);
  });
  test("daily cap is 20 and enforced by the route through the shared counter after validation", () => {
    assert.equal(DAILY_UPLOAD_CAP, 20);
    const src = readFileSync("app/api/vendor/catalog/image-upload/route.ts", "utf8");
    assert.ok(src.indexOf("parseImageUpload(") < src.indexOf("overLimit(") && src.includes("DAILY_UPLOAD_CAP, 86_400_000, true"));
    assert.ok(src.indexOf("mayManageStore") < src.indexOf("batch.create"));
  });
});

const base = { name: "Vitamin C Serum", brand: "Minimalist", category: "skincare", mrp: 599, reason: "Not listed in the catalogue yet." };

describe("product request: wizard fields", () => {
  test("old callers get exactly the same shape", () => {
    const r = parseProductRequest(base);
    assert.ok(r.ok);
    assert.deepEqual(Object.keys(r.value).sort(), ["barcode", "brand", "category", "mrp", "name", "pictureUrls", "reason"]);
    assert.deepEqual(Object.keys(toRequestView("PR-1", { ...r.value, status: "PENDING" })).sort(), ["barcode", "brand", "category", "createdAt", "id", "mrp", "name", "pictureUrls", "reason", "staffNote", "status", "updatedAt"]);
  });
  test("accepts and cleans the new fields", () => {
    const r = parseProductRequest({
      ...base, description: "A  light serum.", tagline: "Glow", ingredientList: "Aqua, Ascorbic Acid", manufacturer: "Acme Labs",
      attributes: { skinTypes: ["Oily", "Oily", "Dry"], concerns: ["Acne"], ingredientTags: ["Vitamin C"] },
      shades: ["01 Ivory", "02 Beige", "01 ivory"], pictureUrls: [imageUrlOf("b".repeat(24)), PIC],
    });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.value.attributes, { skinTypes: ["Oily", "Dry"], concerns: ["Acne"], ingredientTags: ["Vitamin C"] });
    assert.deepEqual(r.value.shades, ["01 Ivory", "02 Beige"]);
    assert.equal(r.value.description, "A light serum.");
    assert.equal(r.value.pictureUrls.length, 2);
    const v = toRequestView("PR-2", { ...r.value, status: "PENDING" });
    assert.equal(v.manufacturer, "Acme Labs");
    assert.deepEqual(v.shades, ["01 Ivory", "02 Beige"]);
  });
  test("wizard category ids map to the stored ones; unknown still refused", () => {
    const c = (category: string) => parseProductRequest({ ...base, category });
    const m = c("cosmetics"); assert.ok(m.ok && m.value.category === "makeup");
    const s = c("body-care"); assert.ok(s.ok && s.value.category === "bath-body");
    assert.ok(!c("toString").ok && !c("__proto__").ok && !c("electronics").ok);
  });
  test("length limits", () => {
    for (const [k, n] of [["description", 1000], ["tagline", 120], ["ingredientList", 3000], ["manufacturer", 200]] as const) {
      assert.ok(parseProductRequest({ ...base, [k]: "a".repeat(n) }).ok, k);
      const bad = parseProductRequest({ ...base, [k]: "a".repeat(n + 1) });
      assert.ok(!bad.ok && bad.field === k, k);
      assert.ok(!parseProductRequest({ ...base, [k]: 5 }).ok, k);
    }
  });
  test("rejects unknown attribute keys and values, too many items, bad shades", () => {
    const bad = (extra: Doc) => parseProductRequest({ ...base, ...extra });
    assert.ok(!bad({ attributes: { skinTypes: ["Purple"] } }).ok);
    assert.ok(!bad({ attributes: { colour: ["Red"] } }).ok);
    assert.ok(!bad({ attributes: { skinTypes: "Oily" } }).ok);
    assert.ok(!bad({ attributes: ["Oily"] }).ok);
    assert.ok(!bad({ attributes: { finish: ["Matte"], coverage: ["Extreme"] } }).ok);
    assert.ok(!parseAttributes({ concerns: Array(13).fill("Acne") }).ok);
    assert.ok(parseAttributes({ concerns: ["Acne", "Dark Spots"], finish: ["Matte"] }).ok);
    assert.ok(!bad({ shades: Array.from({ length: 31 }, (_, i) => `S${i}`) }).ok);
    assert.ok(bad({ shades: Array.from({ length: 30 }, (_, i) => `S${i}`) }).ok);
    assert.ok(!bad({ shades: ["x".repeat(41)] }).ok);
    assert.ok(!bad({ shades: [5] }).ok);
  });
  test("picture rule is not loosened for other hosts or paths", () => {
    assert.ok(!parseProductRequest({ ...base, pictureUrls: ["https://evil.example/a.jpg"] }).ok);
    assert.ok(!parseProductRequest({ ...base, pictureUrls: ["https://glowvai.in/anything.jpg"] }).ok);
    assert.ok(parseProductRequest({ ...base, pictureUrls: [PIC] }).ok);
  });
  test("the route stores the new fields only when sent", () => {
    const src = readFileSync("app/api/vendor/product-requests/route.ts", "utf8");
    for (const k of ["description", "ingredientList", "manufacturer", "attributes", "shades"]) assert.ok(src.includes(`...(input.${k} ?`), k);
  });
});

describe("wizard routes follow the vendor pattern", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  test("options: wrapper, limits, GET only, read-only", () => {
    const s = read("app/api/vendor/catalog/options/route.ts");
    for (const x of ["vendorRoute", "perMinute(", "export const GET", "OPTIONS = preflight", "cachedBrands", "mergeAdminTree"]) assert.ok(s.includes(x), x);
    assert.ok(!s.includes("export const POST") && !/\.(set|update|delete|add|create)\(/.test(s));
  });
  test("find-image: wrapper, limits, hourly cap before any read, registry only, no web fetch", () => {
    const s = read("app/api/vendor/catalog/find-image/route.ts");
    for (const x of ["vendorRoute", "perMinute(", "overLimit(", "glowvaiCatalogueSource", "findImages", "OPTIONS = preflight"]) assert.ok(s.includes(x), x);
    assert.ok(s.indexOf("overLimit(") < s.indexOf("findImages("));
    assert.ok(!/fetch\(/.test(s) && !/fetch\(/.test(read("lib/catalog/imageSources.ts")));
    assert.ok(!/\.(set|update|delete|add)\(/.test(s));
  });
  test("image-upload: wrapper, shared per-minute limit, daily cap, body cap", () => {
    const s = read("app/api/vendor/catalog/image-upload/route.ts");
    for (const x of ["vendorRoute", "perMinute(", "shared: true", "MAX_IMAGE_BODY_BYTES", "OPTIONS = preflight", "me.uid"]) assert.ok(s.includes(x), x);
    assert.ok(!/body\.(vendor|uid)/i.test(s));
  });
  test("catalog-image GET: limiter first, id checked, immutable cache", () => {
    const s = read("app/api/shop/catalog-image/[id]/route.ts");
    assert.ok(s.indexOf("limitByIp(") < s.indexOf("IMAGE_ID_RE.test"));
    assert.ok(s.includes("immutable") && s.includes("nosniff"));
  });
});

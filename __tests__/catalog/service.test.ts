// Owner tests 1, 2, 3, 4, 11 at the service level, with an in-memory store standing in for Firestore.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { attachInTransaction, AttachRefused, findCatalogMatch, lineKey, parseAttach, parseMatchBody, type AttachTx, type CatalogReader, type Row } from "../../lib/catalog/service";
import { toPublicProduct, productLike } from "../../lib/catalog/findMatches";
import { backfillPatches, backfillCatalogKeys } from "../../lib/catalog/backfill";
import { catalogMatchKey, normalizeBrand } from "../../lib/catalog/matchKey";
import { approvalOf } from "../../lib/catalog/types";
import { parseProductRequest, toRequestView, usesCatalogFields } from "../../lib/vendor/productRequests";

type Doc = Record<string, unknown>;

/** In-memory products + per-vendor inventory. Products are only ever written by `createProduct` (the admin path), never by attach. */
class Fake {
  products = new Map<string, Doc>();
  inventory = new Map<string, Doc>(); // "uid/key"
  productWrites = 0;
  createProduct(id: string, d: Doc) {
    this.productWrites++;
    this.products.set(id, { status: "PUBLISHED", productName: d.name, ...d, matchKey: catalogMatchKey({ brand: d.brand, name: d.name, variant: d.variant, size: d.size }), brandKey: normalizeBrand(d.brand) });
  }
  reader(): CatalogReader {
    const rows = (f: (d: Doc) => boolean): Row[] => [...this.products].filter(([, d]) => f(d)).map(([id, data]) => ({ id, data }));
    return {
      byBarcode: async (b) => rows((d) => d.barcode === b),
      byMatchKey: async (k) => rows((d) => d.matchKey === k),
      byBrand: async (bk) => rows((d) => d.brandKey === bk),
    };
  }
  tx(uid: string): AttachTx {
    return {
      readProduct: async (id) => this.products.get(id) ?? null,
      readLine: async (key) => this.inventory.get(`${uid}/${key}`) ?? null,
      writeLine: (key, patch) => this.inventory.set(`${uid}/${key}`, { ...(this.inventory.get(`${uid}/${key}`) ?? {}), ...patch }),
    };
  }
}

const serum = { brand: "Minimalist", name: "Vitamin C Serum", size: "30 ml", mrp: 699 };

describe("owner tests 1,2,3: vendor A creates, B and C find the same product and attach with separate stock", () => {
  const f = new Fake();
  f.createProduct("p-serum", serum); // approved by the admin after vendor A's request

  test("vendor B's same product (different spelling) is an exact match", async () => {
    const m = await findCatalogMatch(f.reader(), { brand: "MINIMALIST", name: "vitamin-c serum", size: "0.03 L" });
    assert.equal(m.kind, "exact");
    assert.equal(m.product?.id, "p-serum");
  });
  test("B and C attach: separate inventory docs, separate stock, one product", async () => {
    const a = parseAttach({ productId: "p-serum", stock: 10, available: true });
    const b = parseAttach({ productId: "p-serum", stock: 5, available: true });
    assert.ok(a.ok && b.ok);
    if (!a.ok || !b.ok) return;
    await attachInTransaction(f.tx("vendorB"), a.value, 1000);
    await attachInTransaction(f.tx("vendorC"), b.value, 1000);
    assert.equal(f.inventory.get("vendorB/p-serum")?.stock, 10);
    assert.equal(f.inventory.get("vendorC/p-serum")?.stock, 5);
    assert.equal(f.inventory.size, 2);
    assert.equal(f.products.size, 1);
    assert.equal(f.productWrites, 1, "attach never writes products");
  });
  test("updating one vendor's stock does not touch the other", async () => {
    const x = parseAttach({ productId: "p-serum", stock: 7, available: false });
    assert.ok(x.ok);
    if (!x.ok) return;
    await attachInTransaction(f.tx("vendorB"), x.value, 2000);
    assert.equal(f.inventory.get("vendorB/p-serum")?.stock, 7);
    assert.equal(f.inventory.get("vendorB/p-serum")?.isAvailable, false);
    assert.equal(f.inventory.get("vendorC/p-serum")?.stock, 5);
  });
  test("the written line never contains a price", () => {
    for (const line of f.inventory.values()) for (const k of Object.keys(line)) assert.ok(!/price|mrp|override|discount/i.test(k), k);
  });
  test("the public subset exposes only id, brand, name, variant, size, mrp, picture, option labels", () => {
    const pub = toPublicProduct(productLike("p-serum", { ...f.products.get("p-serum"), stock: 99, vendorUid: "x", pictures: ["https://x/p.png"] }, 699));
    assert.deepEqual(Object.keys(pub).sort(), ["brand", "id", "mrp", "name", "picture", "size", "variant", "variants"]);
    assert.equal(pub.picture, "https://x/p.png");
  });
});

describe("owner test 4: different size / shade are not merged", () => {
  const f = new Fake();
  f.createProduct("p30", { brand: "Minimalist", name: "Vitamin C Serum", size: "30 ml" });
  f.createProduct("lip02", { brand: "Lakme", name: "Absolute Lipstick", variant: "Shade 02" });
  test("50 ml is not the 30 ml product", async () => assert.equal((await findCatalogMatch(f.reader(), { brand: "Minimalist", name: "Vitamin C Serum", size: "50 ml" })).kind, "none"));
  test("shade 03 is not shade 02", async () => assert.equal((await findCatalogMatch(f.reader(), { brand: "Lakme", name: "Absolute Lipstick", variant: "03" })).kind, "none"));
  test("size not given => possible, needs confirmation", async () => assert.equal((await findCatalogMatch(f.reader(), { brand: "Minimalist", name: "Vitamin C Serum" })).kind, "possible"));
});

describe("only APPROVED + PUBLISHED products are searchable and attachable", () => {
  const f = new Fake();
  f.createProduct("pending", { brand: "Acme", name: "Cream", size: "50g", approvalStatus: "PENDING" });
  f.createProduct("hidden", { brand: "Acme", name: "Toner", size: "50ml", status: "HIDDEN" });
  f.createProduct("rejected", { brand: "Acme", name: "Mask", size: "50g", approvalStatus: "REJECTED" });
  f.createProduct("legacy", { brand: "Acme", name: "Gel", size: "50g" }); // no approvalStatus => APPROVED
  test("pending, hidden and rejected are invisible", async () => {
    for (const [name, size] of [["Cream", "50g"], ["Toner", "50ml"], ["Mask", "50g"]]) assert.equal((await findCatalogMatch(f.reader(), { brand: "Acme", name, size })).kind, "none", name);
  });
  test("a product without approvalStatus counts as APPROVED", async () => {
    assert.equal(approvalOf(undefined), "APPROVED");
    assert.equal((await findCatalogMatch(f.reader(), { brand: "Acme", name: "Gel", size: "50g" })).kind, "exact");
  });
  test("attach refuses unpublished, pending, rejected and missing products", async () => {
    for (const id of ["pending", "hidden", "rejected", "nope"]) {
      await assert.rejects(attachInTransaction(f.tx("v"), { productId: id, variantId: null, stock: 1, available: true }, 1), (e: unknown) => e instanceof AttachRefused && e.code === "PRODUCT_NOT_PUBLISHED", id);
    }
    assert.equal(f.inventory.size, 0);
  });
  test("an option the product does not have is refused; a real one is written under productId::variantId", async () => {
    const g = new Fake();
    g.createProduct("pv", { brand: "B", name: "N", variants: [{ id: "v1", label: "50 ml", price: 100, mrp: 120, stock: null, isAvailable: true }] });
    await assert.rejects(attachInTransaction(g.tx("v"), { productId: "pv", variantId: "zzz", stock: 1, available: true }, 1), AttachRefused);
    await assert.rejects(attachInTransaction(f.tx("v"), { productId: "legacy", variantId: "v1", stock: 1, available: true }, 1), AttachRefused);
    await attachInTransaction(g.tx("v"), { productId: "pv", variantId: "v1", stock: 3, available: true }, 1);
    assert.equal(g.inventory.get(`v/${lineKey("pv", "v1")}`)?.stock, 3);
  });
  test("an existing line keeps its other fields (store price, batch) and lastRestockedAt when stock does not rise", async () => {
    const g = new Fake();
    g.createProduct("p", { brand: "B", name: "N" });
    g.inventory.set("v/p", { productId: "p", stock: 10, isAvailable: true, lastRestockedAt: 5, unitPriceOverride: 100, batchNo: "B1" });
    await attachInTransaction(g.tx("v"), { productId: "p", variantId: null, stock: 4, available: true }, 99);
    const line = g.inventory.get("v/p")!;
    assert.equal(line.stock, 4);
    assert.equal(line.lastRestockedAt, 5);
    assert.equal(line.unitPriceOverride, 100);
    assert.equal(line.batchNo, "B1");
  });
});

describe("owner test 11: a vendor cannot write another vendor's inventory, and cannot send prices", () => {
  test("the body can carry no vendor id and no path", () => {
    for (const bad of [{ vendorUid: "other" }, { uid: "other" }, { vendorId: "o" }]) {
      assert.equal(parseAttach({ productId: "p", stock: 1, available: true, ...bad }).ok, false, JSON.stringify(bad));
    }
    for (const id of ["../vendors/other/vendorInventory/p", "a/b", "p::v", "", "x".repeat(200)]) assert.equal(parseAttach({ productId: id, stock: 1, available: true }).ok, false, id);
  });
  test("price fields are rejected, not ignored", () => {
    for (const k of ["price", "unitPrice", "unitPriceOverride", "mrp", "sellingPrice", "discount", "payout", "brandPrice"]) {
      const r = parseAttach({ productId: "p", stock: 1, available: true, [k]: 1 });
      assert.equal(r.ok, false, k);
      if (!r.ok) assert.equal(r.field, k);
    }
  });
  test("writes land only under the calling vendor", async () => {
    const f = new Fake();
    f.createProduct("p", { brand: "B", name: "N" });
    await attachInTransaction(f.tx("me"), { productId: "p", variantId: null, stock: 1, available: true }, 1);
    assert.deepEqual([...f.inventory.keys()], ["me/p"]);
  });
  test("stock must be an integer 0..100000, available a boolean", () => {
    const base = { productId: "p", available: true };
    for (const stock of [-1, 1.5, 100001, "5", null, NaN, undefined]) assert.equal(parseAttach({ ...base, stock }).ok, false, String(stock));
    for (const stock of [0, 1, 100000]) assert.equal(parseAttach({ ...base, stock }).ok, true, String(stock));
    assert.equal(parseAttach({ productId: "p", stock: 1 }).ok, false);
    assert.equal(parseAttach({ productId: "p", stock: 1, available: "yes" }).ok, false);
    for (const body of [null, [], "x", 5]) assert.equal(parseAttach(body).ok, false);
  });
});

describe("match body validation", () => {
  test("accepts the documented fields and normalises the barcode", () => {
    const r = parseMatchBody({ brand: " Lakme ", name: "Gel", size: "50 ml", barcode: "8901-2345-67890" });
    assert.ok(r.ok);
    if (r.ok) assert.equal(r.value.barcode, "8901234567890");
  });
  test("refuses short brand/name and bad barcodes", () => {
    for (const b of [{ brand: "L", name: "Gel" }, { brand: "Lakme", name: "G" }, { brand: "Lakme", name: "Gel", barcode: "123" }, null, []]) assert.equal(parseMatchBody(b).ok, false);
  });
});

describe("product requests: additive extension", () => {
  const good = (extra: Doc = {}) => ({ name: "Vitamin C Serum", brand: "Glow", category: "skincare", mrp: 499, reason: "Customers keep asking for it", ...extra });
  test("regression: a request with none of the new fields parses to the old shape and skips the catalogue lookup", () => {
    const r = parseProductRequest(good());
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.deepEqual(Object.keys(r.value).sort(), ["barcode", "brand", "category", "mrp", "name", "pictureUrls", "reason"]);
    assert.equal(usesCatalogFields(r.value), false);
  });
  test("the old view shape is unchanged; new fields appear only when stored", () => {
    const base = toRequestView("PR-1", { name: "X", status: "PENDING" });
    assert.ok(!("size" in base) && !("variant" in base) && !("tagline" in base) && !("subcategory" in base));
    assert.equal(toRequestView("PR-1", { name: "X", size: "50 ml" }).size, "50 ml");
  });
  test("new fields are optional, trimmed and length-capped", () => {
    const r = parseProductRequest(good({ size: " 50  ml ", variant: "Rose", tagline: "Glow fast", subcategory: "serum", confirmNew: true }));
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.value.size, "50 ml");
    assert.equal(r.value.confirmNew, true);
    assert.equal(usesCatalogFields(r.value), true);
    for (const bad of [{ size: "x".repeat(41) }, { variant: 5 }, { tagline: "x".repeat(121) }, { confirmNew: "yes" }]) assert.equal(parseProductRequest(good(bad)).ok, false, JSON.stringify(bad));
  });
  test("the route returns 409 codes for exact and possible matches and stores the new fields", () => {
    const src = readFileSync("app/api/vendor/product-requests/route.ts", "utf8");
    for (const s of ["ALREADY_IN_CATALOGUE", "POSSIBLE_MATCH", "usesCatalogFields(input)", "input.confirmNew", "findCatalogMatch"]) assert.ok(src.includes(s), s);
    assert.ok(src.indexOf("usesCatalogFields(input)") < src.indexOf("runTransaction"));
  });
});

describe("route files follow the vendor pattern", () => {
  const attach = readFileSync("app/api/vendor/catalog/attach/route.ts", "utf8");
  const match = readFileSync("app/api/vendor/catalog/match/route.ts", "utf8");
  test("attach: wrapper, shared limits, vendor from token, transaction, no product write", () => {
    for (const s of ["vendorRoute", "perMinute(", "shared: true", "runTransaction", "inventoryCol(me.uid)", "mayManageStore", "parseAttach", "OPTIONS = preflight"]) assert.ok(attach.includes(s), s);
    assert.ok(!/products"\)\.doc\([^)]*\)\s*,/.test(attach) || !/tx\.(set|update|delete)\(productRef/.test(attach));
    assert.ok(!/tx\.(set|update|delete)\(productRef/.test(attach));
    assert.ok(!/body\.(vendor|uid)/i.test(attach));
  });
  test("match: wrapper, limits, hourly shared cap before any read, read-only", () => {
    for (const s of ["vendorRoute", "perMinute(", "overLimit(", "parseMatchBody", "toPublicProduct", "OPTIONS = preflight"]) assert.ok(match.includes(s), s);
    assert.ok(match.indexOf("overLimit(") < match.indexOf("findCatalogMatch("));
    assert.ok(!/\.(set|update|delete|add)\(/.test(match));
  });
});

describe("backfill helper (not run anywhere)", () => {
  const products = [
    { id: "a", data: { brand: "Lakme", productName: "Gel", size: "50 ml", barcode: "8901-234-567-890" } },
    { id: "b", data: { brand: "Lakme", productName: "Gel", size: "50 ml", matchKey: catalogMatchKey({ brand: "Lakme", name: "Gel", size: "50 ml" }), brandKey: "lakme" } },
    { id: "c", data: { productName: "No brand" } },
  ];
  test("adds keys only where missing; skips up-to-date and incomplete products; touches nothing else", () => {
    const p = backfillPatches(products);
    assert.deepEqual(p.map((x) => x.id), ["a"]);
    assert.deepEqual(Object.keys(p[0].patch).sort(), ["barcode", "brandKey", "matchKey"]);
    assert.equal(p[0].patch.matchKey, "lakme|gel||50ml");
  });
  test("dry run writes nothing; a real run merges once per page", async () => {
    const merges: number[] = [];
    const store = { page: async (after: string | null) => (after ? [] : products), merge: async (x: unknown[]) => { merges.push(x.length); } };
    assert.deepEqual(await backfillCatalogKeys(store), { scanned: 3, changed: 1 });
    assert.deepEqual(merges, []);
    await backfillCatalogKeys(store, { dryRun: false });
    assert.deepEqual(merges, [1]);
  });
});

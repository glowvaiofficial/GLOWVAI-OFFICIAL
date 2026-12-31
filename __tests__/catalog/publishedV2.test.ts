// PUBLISHED_V2: imported catalogue products are live for orders and vendors, while PUBLISHED behaviour is unchanged.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isLiveStatus, LIVE_STATUSES } from "../../lib/catalog/liveStatus";
import { isAttachable } from "../../lib/catalog/types";
import { currentUnitPrice, orderItemFor } from "../../lib/shop/variants";
import { catalogViewOf } from "../../lib/shop/reorder";
import { loadPublishedBrandValues } from "../../lib/catalog/brandLoader";

const product = (status: string) => ({ status, productName: "Serum", brandName: "B", brandPrice: 400, pictures: ["https://x/y.webp"] });
const line = { productId: "p1", variantId: null, quantity: 2 } as Parameters<typeof orderItemFor>[1];

describe("isLiveStatus", () => {
  test("accepts PUBLISHED and PUBLISHED_V2 only", () => {
    assert.equal(isLiveStatus("PUBLISHED"), true);
    assert.equal(isLiveStatus("PUBLISHED_V2"), true);
    for (const s of ["DRAFT", "HIDDEN", "published", "", undefined, null, 1]) assert.equal(isLiveStatus(s), false);
    assert.deepEqual([...LIVE_STATUSES], ["PUBLISHED", "PUBLISHED_V2"]);
  });
});

describe("order pricing", () => {
  for (const status of ["PUBLISHED", "PUBLISHED_V2"]) {
    test(`${status} product orders and prices`, () => {
      const r = orderItemFor(product(status), line);
      assert.equal(r.ok, true);
      if (r.ok) { assert.equal(r.item.unitPrice, 400); assert.equal(r.item.totalPrice, 800); }
      assert.equal(currentUnitPrice(product(status), null), 400);
    });
  }
  for (const status of ["DRAFT", "HIDDEN"]) {
    test(`${status} product is refused`, () => {
      const r = orderItemFor(product(status), line);
      assert.equal(r.ok, false);
      assert.equal(currentUnitPrice(product(status), null), null);
    });
  }
  test("a missing product is refused", () => {
    assert.equal(orderItemFor(undefined, line).ok, false);
    assert.equal(currentUnitPrice(undefined, null), null);
  });
});

describe("reorder view", () => {
  test("published flag follows live status", () => {
    assert.equal(catalogViewOf("p", product("PUBLISHED"))?.published, true);
    assert.equal(catalogViewOf("p", product("PUBLISHED_V2"))?.published, true);
    assert.equal(catalogViewOf("p", product("DRAFT"))?.published, false);
    assert.equal(catalogViewOf("p", product("HIDDEN"))?.published, false);
  });
});

describe("isAttachable", () => {
  test("V2 and PUBLISHED are attachable when approved; others are not", () => {
    assert.equal(isAttachable({ status: "PUBLISHED" }), true);
    assert.equal(isAttachable({ status: "PUBLISHED_V2" }), true);
    assert.equal(isAttachable({ status: "PUBLISHED_V2", approvalStatus: "PENDING" }), false);
    assert.equal(isAttachable({ status: "DRAFT" }), false);
    assert.equal(isAttachable({ status: "HIDDEN" }), false);
  });
});

describe("vendor inventory and brand loader", () => {
  test("inventory route accepts live statuses through the helper", () => {
    const src = readFileSync("app/api/vendor/inventory/route.ts", "utf8");
    assert.match(src, /!isLiveStatus\(products\[i\]\.get\("status"\)\)/);
    assert.doesNotMatch(src, /!== "PUBLISHED"/);
  });
  test("brand loader queries both live statuses and still filters by isAttachable", async () => {
    let seen: unknown[] = [];
    const docs = [
      { data: () => ({ status: "PUBLISHED_V2", approvalStatus: "APPROVED" }), get: () => "Acme" },
      { data: () => ({ status: "PUBLISHED", approvalStatus: "REJECTED" }), get: () => "Nope" },
    ];
    const q = { where: (f: string, op: string, v: unknown) => { seen = [f, op, v]; return q; }, select: () => q, limit: () => q, get: async () => ({ docs }) };
    const store = { collection: () => q } as unknown as Parameters<typeof loadPublishedBrandValues>[0];
    assert.deepEqual(await loadPublishedBrandValues(store), ["Acme"]);
    assert.deepEqual(seen, ["status", "in", ["PUBLISHED", "PUBLISHED_V2"]]);
  });
  test("old-client surfaces keep the strict PUBLISHED check", () => {
    for (const f of ["app/api/shop/recommendations/route.ts"]) {
      assert.doesNotMatch(readFileSync(f, "utf8"), /isLiveStatus|PUBLISHED_V2/, f);
    }
  });
  test("a shared link opens an imported product with its own picture and name", () => {
    assert.match(readFileSync("lib/shop/productSharePage.ts", "utf8"), /!isLiveStatus\(data\.status\)/);
  });
  test("flash sales list an imported product only for a client that asks for the whole catalogue", () => {
    const src = readFileSync("app/api/shop/flash-sales/route.ts", "utf8");
    assert.match(src, /p\.status !== "PUBLISHED" && !\(wholeCatalogue && isLiveStatus\(p\.status\)\)/);
    assert.match(src, /get\("catalogue"\) === "2"/);
  });
});

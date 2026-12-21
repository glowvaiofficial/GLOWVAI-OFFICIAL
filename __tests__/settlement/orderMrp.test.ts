import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { orderItemFor } from "../../lib/shop/variants";
import { resolveMrpPaise } from "../../lib/pricing/lineSettlementStore";

const serum = {
  status: "PUBLISHED", productName: "Serum", brandName: "Acme", brandPrice: 400, mrp: 600, pictures: ["a.jpg"],
  variants: [{ id: "30-ml", label: "30 ml", price: 499, mrp: 650, stock: null, isAvailable: true }],
};

describe("order item MRP snapshot", () => {
  test("a variant line stores the variant MRP in rupees, price and totals untouched", () => {
    const out = orderItemFor(serum, { productId: "serum", variantId: "30-ml", quantity: 2 });
    assert.ok(out.ok);
    if (!out.ok) return;
    assert.equal(out.item.mrp, 650);
    assert.equal(out.item.unitPrice, 499);
    assert.equal(out.item.totalPrice, 998);
  });

  test("a plain product uses the productMrp rule: mrp, else worked back from brandPrice and brandDiscount", () => {
    const a = orderItemFor({ status: "PUBLISHED", productName: "C", brandPrice: 350, mrp: 500 }, { productId: "c", variantId: null, quantity: 1 });
    assert.equal(a.ok && a.item.mrp, 500);
    const b = orderItemFor({ status: "PUBLISHED", productName: "C", brandPrice: 350, brandDiscount: 30 }, { productId: "c", variantId: null, quantity: 1 });
    assert.equal(b.ok && b.item.mrp, 500);
  });

  test("regression: every pre-existing field is byte-identical; mrp is the only addition", () => {
    const out = orderItemFor({ status: "PUBLISHED", productName: "Cleanser", brandName: "Acme", brandPrice: 350.4, pictures: ["x.jpg"] }, { productId: "c", variantId: null, quantity: 3 });
    assert.ok(out.ok);
    if (!out.ok) return;
    const { mrp, ...rest } = out.item;
    assert.equal(mrp, 350.4); // no mrp and no discount: productMrp returns brandPrice as stored
    assert.equal(JSON.stringify(rest), JSON.stringify({
      productId: "c", sku: "c", title: "Cleanser", productName: "Cleanser", brand: "Acme", unitPrice: 350, quantity: 3, totalPrice: 1050,
      imageUrl: "x.jpg", variantId: null, variantLabel: null, hasBeautyProtection: false, beautyProtectionFee: 0,
    }));
  });

  test("a product that still has no price is refused exactly as before", () => {
    const out = orderItemFor({ status: "PUBLISHED", productName: "Free", brandPrice: 0.4 }, { productId: "f", variantId: null, quantity: 1 });
    assert.equal(out.ok, false); // price rounds to 0, still refused exactly as before
  });
});

describe("settlement MRP lookup", () => {
  test("prefers item.mrp over the variant and the product", () => {
    const product = { mrp: 900, variants: [{ id: "30-ml", mrp: 800 }] };
    assert.equal(resolveMrpPaise({ mrp: 650, variantId: "30-ml" }, product), 65000);
  });
  test("old order items without mrp still fall back: variant, then product", () => {
    const product = { mrp: 900, variants: [{ id: "30-ml", mrp: 800 }] };
    assert.equal(resolveMrpPaise({ variantId: "30-ml" }, product), 80000);
    assert.equal(resolveMrpPaise({}, product), 90000);
    assert.equal(resolveMrpPaise({}, undefined), null);
  });
  test("a bad stored mrp is skipped, not trusted", () => {
    assert.equal(resolveMrpPaise({ mrp: 0 }, { mrp: 120 }), 12000);
    assert.equal(resolveMrpPaise({ mrp: "500" }, undefined), null);
  });
});

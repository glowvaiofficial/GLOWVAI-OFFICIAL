import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Guests may browse. Anything that orders, spends, earns or posts needs an account made with a phone number.
const GATED = [
  "orders/route.ts",
  "cart/route.ts",
  "scan-history/route.ts",
  "gift-cards/redeem/route.ts",
  "referral/apply/route.ts",
  "subscriptions/route.ts",
  "subscriptions/[id]/route.ts",
  "affiliate/route.ts",
  "products/[id]/questions/route.ts",
];

for (const route of GATED) {
  test(`${route} refuses a guest`, () => {
    const src = readFileSync(`app/api/shop/${route}`, "utf8");
    assert.match(src, /requirePhoneAccount\(customer\)/);
    assert.match(src, /if \((phoneGate|gate)\) return /);
  });
}

test("buying a gift card and saving a card refuse a guest", () => {
  assert.match(readFileSync("app/api/shop/gift-cards/purchase/route.ts", "utf8"), /gate\(req, "gift-card-purchase", 10, true\)/);
  assert.match(readFileSync("app/api/shop/payment-methods/route.ts", "utf8"), /gate\(req, "payment-methods-post", 10, true\)/);
});

test("an old guest subscription can still be cancelled", () => {
  assert.match(readFileSync("app/api/shop/subscriptions/[id]/route.ts", "utf8"), /action === "cancel" \? null : requirePhoneAccount/);
});

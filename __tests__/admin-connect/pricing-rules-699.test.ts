import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { COUPON_VALUES, deliveryFeeFor, freeAboveShownBy, OLD_FREE_DELIVERY_ABOVE } from "../../glowvai-app/shared/pricing-rules.mjs";
import { resolveBag } from "../../lib/shop/offerResolve";

const shown = (v: string | null) => freeAboveShownBy({ get: (n: string) => (n === "x-glowvai-free-above" ? v : null) });
type Row = Record<string, unknown>;
// Only what resolveBag asks: this customer's orders with the code, and no admin offers.
function store(orders: Row[] = []) {
  const query = (rows: Row[]): Row => ({
    where: (f: string, _o: string, v: unknown) => query(rows.filter((r) => r[f] === v)),
    limit: () => query(rows),
    get: async () => ({ docs: rows.map((r, i) => ({ id: `d${i}`, data: () => r })) }),
  });
  return { collection: (name: string) => query(name === "orders" ? orders : []) } as never;
}
const bag = (code: string, total: number, orders: Row[] = []) =>
  resolveBag(store(orders), { rawCode: code, lines: [{ productId: "p", category: "", total }], uid: "u1", now: 1 });

describe("free delivery above 699", () => {
  test("an app that shows 699 is charged by 699", () => {
    const freeAbove = shown("699");
    assert.equal(deliveryFeeFor({ itemTotal: 699, area: "", freeAbove }), 29);
    assert.equal(deliveryFeeFor({ itemTotal: 700, area: "", freeAbove }), 0);
    assert.equal(deliveryFeeFor({ itemTotal: 300, area: "Benz Circle", freeAbove }), 0);
  });
  test("an older app, which shows 499, is charged by 499", () => {
    for (const v of [null, "", "499", "x"]) assert.equal(shown(v), OLD_FREE_DELIVERY_ABOVE);
    assert.equal(deliveryFeeFor({ itemTotal: 600, area: "", freeAbove: shown(null) }), 0);
  });
});

describe("the built-in code", () => {
  test("GLOW50 no longer works", async () => {
    assert.equal("GLOW50" in COUPON_VALUES, false);
    assert.deepEqual(await bag("GLOW50", 2000), { ok: false, error: "That coupon code is not valid.", badCode: true });
  });
  test("FIRST needs 699 of items", async () => {
    assert.deepEqual(await bag("FIRST", 600), { ok: false, error: "Minimum order ₹699. Add ₹99 more to use this code.", badCode: false });
    const r = await bag("first", 699);
    assert.ok(r.ok && r.chosen?.discount === 50 && r.chosen.source === "builtin" && r.offer?.firstOrderOnly);
  });
  test("FIRST is for a first order; a cancelled order gives it back", async () => {
    const used = { userId: "u1", couponCode: "FIRST", status: "DELIVERED" };
    assert.equal((await bag("FIRST", 900, [used])).ok, false);
    assert.equal((await bag("FIRST", 900, [{ ...used, status: "CANCELLED" }])).ok, true);
    assert.equal((await bag("FIRST", 900, [{ ...used, userId: "u2" }])).ok, true);
  });
});

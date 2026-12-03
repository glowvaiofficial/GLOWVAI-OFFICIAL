// Module 7: Offers / coupons and Flash sales. Admin creates -> shop quote and checkout apply (server price) -> limits, expiry, switch off.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, STAFF_PASSWORD, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "7 Offers and Flash sales";
  const { admins } = ctx;
  const pid = await addProductViaAdmin(admins.super, { productName: "E2E Offer Product", category: "Treatments", brandPrice: 1000 });
  // Offers and flash sales need a recent password confirmation (money actions, round 2 of the gap fixes).
  await admins.super.stepUp(STAFF_PASSWORD);
  const lines = (q = 1) => [{ productId: pid, quantity: q }];
  const order = (c, extra = {}, q = 1) => shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: lines(q), address: ADDRESS, ...extra } });
  const offer = (over = {}) => ({ code: "E2E10", automatic: false, name: "E2E ten percent", type: "percent", value: 10, maxDiscount: null, minSubtotal: 0, category: null, startsAt: null, endsAt: null, enabled: true, perCustomerLimit: 1, totalLimit: 2, ...over });
  let offerId;
  const a = await newCustomer();

  await check(M, "7.1", "Role limit: only Super Admin may create offers (Finance and Support refused); invalid input is refused with a sentence", async () => {
    const f = await admins.finance.rpc("createOffer", offer({ code: "NOPE10" }), "x");
    const s = await admins.support.rpc("createOffer", offer({ code: "NOPE11" }), "x");
    eq([f.status, s.status], [403, 403], "refused");
    const bad = await admins.super.rpc("createOffer", offer({ value: 0 }), "x");
    eq(bad.status, 400, "invalid value");
    return { invalid: bad.json.error };
  });

  await check(M, "7.2", "Admin creates a 10% code offer: stored in `offers` with updatedBy = session name; duplicate code refused", async () => {
    const r = await admins.super.rpc("createOffer", offer(), "x");
    eq(r.status, 200, `create ${JSON.stringify(r.json)}`);
    offerId = r.json.result.id;
    const d = await doc(`offers/${offerId}`);
    eq(d.code, "E2E10", "code");
    eq(d.updatedBy, "E2E Super Admin", "updatedBy");
    const dup = await admins.super.rpc("createOffer", offer(), "x");
    eq(dup.status, 400, "duplicate code");
    return { id: offerId, duplicate: dup.json.error };
  });

  await check(M, "7.3", "Shop quote applies the code: discount = 10% of the server price (never the client's)", async () => {
    const q = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "e2e10", lines: [{ productId: pid, quantity: 2, unitPrice: 1 }] } });
    eq(q.status, 200, `quote ${JSON.stringify(q.json)}`);
    eq(q.json.subtotal, 2000, "subtotal from the catalogue");
    eq(q.json.chosen.discount, 200, "10% of 2000");
    return q.json;
  });

  await check(M, "7.4", "Checkout applies the code: order stores couponCode and discountAmount; grand total = subtotal - discount + fees", async () => {
    const r = await order(a, { couponCode: "E2E10" }, 2);
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    eq(r.json.pricing.discountAmount, 200, "discount");
    const o = await doc(`orders/${r.json.orderId}`);
    eq(o.couponCode, "E2E10", "couponCode on order");
    eq(r.json.pricing.grandTotal, r.json.pricing.subtotal - 200 + r.json.pricing.deliveryFee, "grand total");
    ctx.couponOrder = r.json.orderId;
    return { pricing: r.json.pricing };
  });

  await check(M, "7.5", "Per-customer limit: the same customer cannot use the code a second time (400)", async () => {
    const r = await order(a, { couponCode: "E2E10" });
    eq(r.status, 400, `second use ${JSON.stringify(r.json)}`);
    eq(r.json.code, "COUPON_INVALID", "code");
    return r.json;
  });

  await check(M, "7.6", "Total limit 2: a second customer can use it, a third is told it is fully used; a cancelled order frees one use", async () => {
    const b = await newCustomer();
    const rb = await order(b, { couponCode: "E2E10" });
    eq(rb.status, 200, `second customer ${JSON.stringify(rb.json)}`);
    const c = await newCustomer();
    const rc = await order(c, { couponCode: "E2E10" });
    eq(rc.status, 400, "third customer refused");
    assert(/fully used/i.test(rc.json.error), "message", rc.json);
    await admins.super.ok("cancelOrder", rb.json.orderId, "Free the coupon use", "x");
    const rd = await order(c, { couponCode: "E2E10" });
    eq(rd.status, 200, `after a cancellation ${JSON.stringify(rd.json)}`);
    return { thirdBefore: rc.json.error, thirdAfterCancel: rd.status };
  });

  await check(M, "7.7", "Switch off: setOfferEnabled(false) makes the shop refuse the code at once; on again restores it", async () => {
    await admins.super.ok("updateOffer", offerId, offer({ totalLimit: null, perCustomerLimit: 5 }), "x");
    await admins.super.ok("setOfferEnabled", offerId, false, "x");
    const q = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "E2E10", lines: lines() } });
    eq(q.status, 400, "refused while off");
    await admins.super.ok("setOfferEnabled", offerId, true, "x");
    const q2 = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "E2E10", lines: lines() } });
    eq(q2.status, 200, "applies again");
    return { off: q.json.error, on: q2.json.chosen };
  });

  await check(M, "7.8", "Expiry and start: an expired code and a not-yet-started code are refused by the shop", async () => {
    const now = Date.now();
    await admins.super.ok("createOffer", offer({ code: "E2EOLD", name: "expired", startsAt: now - 200000, endsAt: now - 100000, totalLimit: null }), "x");
    await admins.super.ok("createOffer", offer({ code: "E2EFUTURE", name: "future", startsAt: now + 3600000, endsAt: now + 7200000, totalLimit: null }), "x");
    const o = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "E2EOLD", lines: lines() } });
    const f = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "E2EFUTURE", lines: lines() } });
    eq([o.status, f.status], [400, 400], "both refused");
    return { expired: o.json.error, future: f.json.error };
  });

  await check(M, "7.9", "Minimum order value is enforced (code with minimum 5000 refused on a 1000 bag)", async () => {
    await admins.super.ok("createOffer", offer({ code: "E2EMIN", name: "min", minSubtotal: 5000, totalLimit: null }), "x");
    const q = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { code: "E2EMIN", lines: lines() } });
    eq(q.status, 400, "refused");
    return q.json;
  });

  await check(M, "7.10", "Automatic offer (no code) is applied by the quote without any code", async () => {
    await admins.super.ok("createOffer", offer({ code: null, automatic: true, name: "auto five", type: "flat", value: 50, totalLimit: null, perCustomerLimit: 10 }), "x");
    const q = await shop("POST", "/api/shop/offers/quote", { token: a.idToken, body: { lines: lines() } });
    eq(q.status, 200, `quote ${JSON.stringify(q.json)}`);
    eq(q.json.chosen?.source !== undefined, true, "an offer was chosen");
    return q.json.chosen;
  });

  // ---- Flash sales
  const fpid = await addProductViaAdmin(admins.super, { productName: "E2E Flash Product", category: "Suncare", brandPrice: 1000 });
  let saleId;
  const sale = (over = {}) => ({ name: "E2E weekend glow", productIds: [fpid], discountPercent: 20, startsAt: Date.now() - 1000, endsAt: Date.now() + 3600000, stockCap: 3, perCustomerLimit: 2, enabled: true, ...over });
  const buy = (c, q, product = fpid) => shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: product, quantity: q }], address: ADDRESS } });

  await check(M, "7.11", "Admin creates a flash sale; role limit (Finance refused); it appears in the public /api/shop/flash-sales with the sale price", async () => {
    const f = await admins.finance.rpc("createFlashSale", sale(), "x");
    eq(f.status, 403, "finance refused");
    const r = await admins.super.rpc("createFlashSale", sale(), "x");
    eq(r.status, 200, `create ${JSON.stringify(r.json)}`);
    saleId = r.json.result.id;
    const pub = await shop("GET", "/api/shop/flash-sales");
    const live = pub.json.sales?.find((s) => s.id === saleId) ?? pub.json.flashSales?.find((s) => s.id === saleId);
    assert(live, "sale is listed", pub.json);
    eq(live.items[0].salePrice, 800, "sale price 20% off 1000");
    return { listed: { id: live.id, remaining: live.remaining, item: live.items[0] } };
  });

  await check(M, "7.12", "Checkout prices flash units: buying 3 with per-customer limit 2 gives 2 units at 800 and 1 at 1000 (total 2600)", async () => {
    const c = await newCustomer();
    const r = await buy(c, 3);
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    eq(r.json.pricing.subtotal, 2600, "subtotal");
    const o = await doc(`orders/${r.json.orderId}`);
    eq(o.items[0].flashUnits, 2, "flash units");
    return { subtotal: r.json.pricing.subtotal, flashUnits: o.items[0].flashUnits };
  });

  await check(M, "7.13", "Sale unit cap (3): after 2 units went, a new customer gets only the 1 remaining unit at the sale price", async () => {
    const c = await newCustomer();
    const r = await buy(c, 2);
    eq(r.status, 200, "order");
    eq(r.json.pricing.subtotal, 800 + 1000, "1 flash unit + 1 normal");
    const pub = await shop("GET", "/api/shop/flash-sales");
    const list = pub.json.sales ?? pub.json.flashSales ?? [];
    assert(!list.some((s) => s.id === saleId), "a sold-out sale is no longer listed", list);
    return { subtotal: r.json.pricing.subtotal };
  });

  await check(M, "7.14", "Switch off and expiry: a disabled sale and a sale whose end time passed give no discount", async () => {
    const p2 = await addProductViaAdmin(admins.super, { productName: "E2E Flash Two", category: "Suncare", brandPrice: 1000 });
    const mk = (over = {}) => sale({ name: "E2E second", productIds: [p2], stockCap: null, perCustomerLimit: 5, ...over });
    const id2 = (await admins.super.ok("createFlashSale", mk(), "x")).id;
    const c = await newCustomer();
    const on = await buy(c, 1, p2);
    eq(on.json.pricing.subtotal, 800, "discount while on");
    await admins.super.ok("setFlashSaleEnabled", id2, false, "x");
    const d = await newCustomer();
    const off = await buy(d, 1, p2);
    eq(off.json.pricing.subtotal, 1000, "no discount while off");
    await admins.super.ok("setFlashSaleEnabled", id2, true, "x");
    await admins.super.ok("updateFlashSale", id2, mk({ startsAt: Date.now() - 5000, endsAt: Date.now() - 1000 }), "x");
    const e = await newCustomer();
    const expired = await buy(e, 1, p2);
    eq(expired.json.pricing.subtotal, 1000, "no discount after the end time");
    return { on: on.json.pricing.subtotal, off: off.json.pricing.subtotal, expired: expired.json.pricing.subtotal };
  });

  await check(M, "7.15", "A past end time is refused when creating a flash sale", async () => {
    const r = await admins.super.rpc("createFlashSale", sale({ endsAt: Date.now() - 1000, startsAt: Date.now() - 5000 }), "x");
    eq(r.status, 400, "refused");
    return r.json;
  });

  await check(M, "7.16", "Two overlapping sales on one product: the lowest price wins, and when it is sold out the other sale applies (also on the public listing)", async () => {
    // The two sales are written with fixed ids, in the exact shape the admin writes, so the order is the same on every run.
    // "first" is 20% off with 10 units; "second" is 30% off with 1 unit. Lowest price wins: second (700), then, once its
    // single unit is gone, first (800). The public listing shows the product under one sale only, the best live one.
    const p3 = await addProductViaAdmin(admins.super, { productName: "E2E Flash Three", category: "Suncare", brandPrice: 1000 });
    const mk = (over) => ({ ...sale(over), updatedAt: Date.now(), updatedBy: "E2E Super Admin" });
    await fsdb().doc("flashSales/e2e-a-first").set(mk({ name: "E2E first", productIds: [p3], stockCap: 10, perCustomerLimit: 5 }));
    await fsdb().doc("flashSales/e2e-b-second").set(mk({ name: "E2E second overlap", productIds: [p3], discountPercent: 30, stockCap: 1, perCustomerLimit: 1 }));
    const listed = async () => {
      const l = (await shop("GET", "/api/shop/flash-sales")).json.sales || [];
      return l.filter((s) => s.items.some((i) => i.productId === p3)).map((s) => ({ name: s.name, salePrice: s.items.find((i) => i.productId === p3).salePrice }));
    };
    const before = await listed();
    eq(before.length, 1, `one listing for the product, got ${JSON.stringify(before)}`);
    eq(before[0].salePrice, 700, "the listing shows the lowest price");
    const c1 = await newCustomer();
    const first = await buy(c1, 1, p3);
    eq(first.json.pricing.subtotal, 700, "first customer gets the lowest price");
    const c2 = await newCustomer();
    const r = await buy(c2, 1, p3);
    eq(r.json.pricing.subtotal, 800, `the sold-out sale no longer applies; the other sale does (subtotal ${r.json.pricing.subtotal})`);
    const after = await listed();
    eq(after.length === 1 && after[0].salePrice, 800, `the listing now shows the other sale: ${JSON.stringify(after)}`);
    return { first: first.json.pricing.subtotal, second: r.json.pricing.subtotal, listing: after };
  });
  await admins.super.lock();
}

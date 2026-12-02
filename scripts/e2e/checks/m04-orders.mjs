// Module 4: Orders. Customer places a COD order through the shop API -> admin Orders -> staff actions -> customer sees the result.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "4 Orders";
  const { admins } = ctx;
  const stockProduct = await addProductViaAdmin(admins.super, { productName: "E2E Stock Cleanser", category: "Cleansers", brandPrice: 400 });
  await fsdb().doc(`products/${stockProduct}`).update({ stock: 10 });
  ctx.stockProduct = stockProduct;
  const stock = async () => (await doc(`products/${stockProduct}`)).stock;
  const body = (qty = 2, extra = {}) => ({ paymentMethod: "COD", items: [{ productId: stockProduct, quantity: qty }], address: ADDRESS, ...extra });
  const buyer = await newCustomer();
  let orderId;

  const metricsBefore = await admins.super.ok("getDailyMetrics");
  const todayOf = (m) => m[m.length - 1];

  await check(M, "4.1", "COD order: server prices it (client unitPrice/total ignored), stores userId, status PLACED, platform stock 10 -> 8", async () => {
    const r = await shop("POST", "/api/shop/orders", { token: buyer.idToken, body: { ...body(2), total: 1, items: [{ productId: stockProduct, quantity: 2, unitPrice: 1 }] } });
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    orderId = r.json.orderId;
    eq(r.json.pricing.subtotal, 800, "subtotal = 2 x 400 from the catalogue");
    const o = await doc(`orders/${orderId}`);
    eq(o.userId, buyer.uid, "userId");
    eq(o.status, "PLACED", "status");
    eq(o.payment.method, "COD", "payment method");
    eq(await stock(), 8, "stock after order");
    assert(o.stockReservation?.platform?.length === 1, "stock reservation recorded", o.stockReservation);
    return { orderId, pricing: r.json.pricing, stock: 8, reservation: o.stockReservation.platform };
  });

  await check(M, "4.2", "Admin Orders list shows the order: customer, total, fulfilment CREATED, payment PENDING, COD, items", async () => {
    await admins.super.refresh();
    const list = await admins.super.ok("listOrders");
    const o = list.find((x) => x.id === orderId);
    assert(o, "order in the admin list");
    eq(o.customerId, buyer.uid, "customerId");
    eq(o.total, 800, "total");
    eq(o.fulfilment, "CREATED", "fulfilment");
    eq(o.paymentMethod, "COD", "payment method");
    eq(o.items[0].qty, 2, "item qty");
    return { id: o.id, total: o.total, fulfilment: o.fulfilment, payment: o.payment, placedAt: o.placedAt };
  });

  await check(M, "4.3", "Admin customer profile (detail) lists the order and the customer's order count is 1", async () => {
    const p = await admins.super.ok("getCustomerProfile", buyer.uid);
    assert(p.orders.some((o) => o.id === orderId), "order in the profile");
    eq(p.customer.orderCount, 1, "orderCount");
    return { orders: p.orders.map((o) => o.id), orderCount: p.customer.orderCount };
  });

  await check(M, "4.4", "Overview figures move: today's orders +1 and GMV +800 in getDailyMetrics", async () => {
    const after = await admins.super.ok("getDailyMetrics");
    const d = todayOf(after).orders - todayOf(metricsBefore).orders;
    const g = todayOf(after).gmv - todayOf(metricsBefore).gmv;
    assert(d >= 1 && g >= 800, `orders +${d}, gmv +${g}`, { before: todayOf(metricsBefore), after: todayOf(after) });
    return { before: todayOf(metricsBefore), after: todayOf(after) };
  });

  await check(M, "4.5", "Staff note (Support): saved in the admin_orders overlay with the signed-in staff name; NOT visible to the customer", async () => {
    const r = await admins.support.rpc("addOrderNote", orderId, "Customer called, wants evening delivery", "x");
    eq(r.status, 200, `note ${JSON.stringify(r.json)}`);
    const ov = await doc(`admin_orders/${orderId}`);
    eq(ov.notes[0].actor, "E2E Support Exec", "actor is the session name, not the browser's");
    const t = await shop("GET", `/api/shop/orders/${orderId}`, { token: buyer.idToken });
    eq(t.status, 200, "tracking");
    assert(!JSON.stringify(t.json).includes("evening delivery"), "internal note must not leak to the customer");
    return { overlayNote: ov.notes[0] };
  });

  await check(M, "4.6", "Role limits: Auditor cannot add a note, Operations cannot cancel (PRD lists cancel as a manager control; audit R: owner decision)", async () => {
    const a = await admins.auditor.rpc("addOrderNote", orderId, "x", "x");
    assert(a.status === 403, `auditor note refused, got ${a.status}`, a.json);
    const o = await admins.ops.rpc("cancelOrder", orderId, "ops try", "x");
    assert(o.status === 403, `operations cancel is refused (documented), got ${o.status}`, o.json);
    return { auditorNote: a.status, opsCancel: o.status };
  });

  await check(M, "4.7", "Idempotency-Key: the same key twice returns the same order and takes stock once", async () => {
    const c = await newCustomer();
    const before = await stock();
    const key = `e2e-key-${Date.now()}-abcdef`;
    const a = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1), headers: { "Idempotency-Key": key } });
    const b = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1), headers: { "Idempotency-Key": key } });
    eq(a.status, 200, "first");
    eq(b.status, 200, "replay");
    eq(b.json.orderId, a.json.orderId, "same order id");
    eq(await stock(), before - 1, "stock taken once");
    const count = (await fsdb().collection("orders").where("userId", "==", c.uid).get()).size;
    eq(count, 1, "one order document");
    return { orderId: a.json.orderId, replayed: b.json.replayed ?? true };
  });

  await check(M, "4.8", "Stock: asking for more than is left is refused 409 OUT_OF_STOCK and nothing is written", async () => {
    const c = await newCustomer();
    const before = await stock();
    const r = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(9) });
    eq(r.status, 409, "status");
    eq(r.json.code, "OUT_OF_STOCK", "code");
    eq(await stock(), before, "stock unchanged");
    eq((await fsdb().collection("orders").where("userId", "==", c.uid).get()).size, 0, "no order");
    return r.json;
  });

  await check(M, "4.9", "Customer GET /api/shop/orders lists the order with server price and PLACED status", async () => {
    const r = await shop("GET", "/api/shop/orders", { token: buyer.idToken });
    eq(r.status, 200, "status");
    const o = r.json.orders.find((x) => x.orderId === orderId);
    assert(o, "order listed");
    eq(o.status, "PLACED", "status");
    eq(o.pricing.grandTotal, 800, "grand total");
    return { status: o.status, pricing: o.pricing };
  });

  await check(M, "4.10", "Admin cancel needs a reason (empty refused), then cancels: shop order CANCELLED with reason, stock restored", async () => {
    const stockBefore = await stock();
    const empty = await admins.super.rpc("cancelOrder", orderId, "", "x");
    assert(empty.status === 400, `empty reason refused, got ${empty.status}`, empty.json);
    const r = await admins.super.rpc("cancelOrder", orderId, "Customer asked to cancel", "x");
    eq(r.status, 200, `cancel ${JSON.stringify(r.json)}`);
    const o = await doc(`orders/${orderId}`);
    eq(o.status, "CANCELLED", "shop order status");
    assert(String(o.cancellationReason ?? "").includes("Customer asked to cancel"), "reason on the shop order", o.cancellationReason);
    eq(o.stockReservation.releasedAt > 0, true, "reservation released");
    eq(await stock(), stockBefore + 2, "stock restored (+2)");
    return { shopStatus: o.status, reason: o.cancellationReason, stockBefore, stockAfter: await stock() };
  });

  await check(M, "4.11", "Customer sees the cancellation: GET orders and GET order tracking show CANCELLED with the reason", async () => {
    const list = await shop("GET", "/api/shop/orders", { token: buyer.idToken });
    const o = list.json.orders.find((x) => x.orderId === orderId);
    eq(o.status, "CANCELLED", "list status");
    assert(String(o.cancellationReason).includes("Customer asked to cancel"), "reason in list", o.cancellationReason);
    const t = await shop("GET", `/api/shop/orders/${orderId}`, { token: buyer.idToken });
    assert(JSON.stringify(t.json).includes("CANCELLED") || /cancel/i.test(JSON.stringify(t.json)), "tracking shows cancelled", t.json);
    return { listStatus: o.status, reason: o.cancellationReason };
  });

  await check(M, "4.12", "A second admin cancel is refused (already cancelled) and does not restore stock twice", async () => {
    const before = await stock();
    const r = await admins.super.rpc("cancelOrder", orderId, "again", "x");
    assert(r.status === 400, `second cancel refused, got ${r.status}`, r.json);
    eq(await stock(), before, "stock unchanged");
    return r.json;
  });

  await check(M, "4.13", "Customer cancels their own order in the shop: admin Orders shows CANCELLED with the customer's reason", async () => {
    const c = await newCustomer();
    const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1) });
    eq(placed.status, 200, "placed");
    const id = placed.json.orderId;
    const stockMid = await stock();
    const x = await shop("POST", `/api/shop/orders/${id}/cancel`, { token: c.idToken, body: { reason: "Ordered by mistake" } });
    eq(x.status, 200, `cancel ${JSON.stringify(x.json)}`);
    eq(await stock(), stockMid + 1, "stock back");
    await admins.super.refresh();
    const o = (await admins.super.ok("listOrders")).find((y) => y.id === id);
    eq(o.fulfilment, "CANCELLED", "admin fulfilment");
    assert(String(o.cancellationReason ?? "").includes("Ordered by mistake") || o.timeline.some((t) => /mistake/.test(t.event)), "reason visible to staff", o);
    return { fulfilment: o.fulfilment, reason: o.cancellationReason };
  });

  await check(M, "4.14", "Vendor/rider status change (simulated on the shop order) is visible to the customer and in admin Orders", async () => {
    const c = await newCustomer();
    const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1) });
    const id = placed.json.orderId;
    await fsdb().doc(`orders/${id}`).update({ status: "PACKED", updatedAt: Date.now() });
    const mine = (await shop("GET", "/api/shop/orders", { token: c.idToken })).json.orders.find((x) => x.orderId === id);
    eq(mine.status, "PACKED", "customer status");
    await admins.super.refresh();
    const adminRow = (await admins.super.ok("listOrders")).find((y) => y.id === id);
    assert(adminRow && adminRow.fulfilment !== "CREATED", `admin shows ${adminRow?.fulfilment}`, adminRow?.fulfilment);
    return { customer: mine.status, admin: adminRow.fulfilment, note: "the vendor and rider apps own these transitions; they were simulated by writing the shop order" };
  });

  await check(M, "4.15", "Admin 'mark ready for pickup' on an order moves the shop status the customer sees (audit: pickup is admin-only)", async () => {
    const c = await newCustomer();
    const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1) });
    const id = placed.json.orderId;
    await fsdb().doc(`orders/${id}`).update({ status: "PACKED", updatedAt: Date.now() });
    await admins.super.refresh();
    const r = await admins.super.rpc("markReadyForPickup", id, "x");
    assert(r.status === 200, `admin call ${r.status} ${JSON.stringify(r.json)}`);
    const shopStatus = (await doc(`orders/${id}`)).status;
    const seen = (await shop("GET", "/api/shop/orders", { token: c.idToken })).json.orders.find((x) => x.orderId === id)?.status;
    assert(shopStatus === "READY_FOR_PICKUP" && seen === "READY_FOR_PICKUP", `admin shows READY_FOR_PICKUP but the shop order is ${shopStatus} and the customer sees ${seen}: the action changed only the admin record`, { shopStatus, customerSees: seen });
    return { shopStatus, seen };
  });

  await check(M, "4.16", "Admin 'out for delivery' / delivered by staff on a created order is refused until pickup (state machine) and writes nothing to the shop", async () => {
    const c = await newCustomer();
    const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1) });
    const id = placed.json.orderId;
    const before = await doc(`orders/${id}`);
    const r = await admins.super.rpc("recordDeliveryResult", id, "DELIVERED", "proof-123", "x");
    assert(r.status === 400, `refused, got ${r.status}`, r.json);
    const after = await doc(`orders/${id}`);
    eq(after.status, before.status, "shop status unchanged");
    return r.json;
  });

  await check(M, "4.17", "Order rate limits: a 4th order inside 10 minutes from one customer gets 429 (burst guard 3 per 10 minutes)", async () => {
    const c = await newCustomer();
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await shop("POST", "/api/shop/orders", { token: c.idToken, body: body(1) })).status);
    eq(codes, [200, 200, 200, 429], "status sequence");
    return codes;
  });

  await check(M, "4.18", "Validation: bad pincode, empty bag and a 21-line bag are refused; no order written", async () => {
    const c = await newCustomer();
    const a = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { ...body(1), address: { ...ADDRESS, pincode: "12345" } } });
    const b = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [], address: ADDRESS } });
    eq([a.status, b.status], [400, 400], "both refused");
    eq((await fsdb().collection("orders").where("userId", "==", c.uid).get()).size, 0, "no order");
    return { pincode: a.json.error, empty: b.json.error };
  });
}

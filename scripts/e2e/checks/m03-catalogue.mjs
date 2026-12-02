// Module 3: catalogue seed for orders. Products are created through the admin's real route and read by the shop.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "3 Catalogue";
  const { admins } = ctx;

  await check(M, "3.1", "Admin creates a product (POST /api/admin/products): PUBLISHED, createdBy staff, audit record written", async () => {
    const pid = await addProductViaAdmin(admins.super, { productName: "E2E Moisturiser", category: "Moisturizers", brandPrice: 800 });
    const p = await doc(`products/${pid}`);
    eq(p.status, "PUBLISHED", "status");
    eq(p.brandPrice, 800, "price");
    assert(p.createdBy?.name === "E2E Super Admin", "createdBy is the staff member", p.createdBy);
    const audit = (await fsdb().collection("admin_audit").where("entity", "==", pid).get()).docs.map((d) => d.data());
    assert(audit.length >= 1, "audit entry for the product", audit);
    ctx.product2 = pid;
    return { pid, audit: audit.map((a) => ({ action: a.action, actor: a.actor })) };
  });

  await check(M, "3.2", "Role limits: Support cannot create a product (403), Auditor cannot edit one", async () => {
    const r = await admins.support.post("/api/admin/products", { brandName: "X", productName: "Nope", category: "Serums", volume: "1 ml", brandPrice: 10 });
    eq(r.status, 403, "support create");
    const e = await fetchPatch(admins.auditor, ctx.productId, { status: "HIDDEN" });
    eq(e.status, 403, "auditor edit");
    return { supportCreate: r.status, auditorEdit: e.status };
  });

  await check(M, "3.3", "Validation: price 0 and unknown category are refused with a plain sentence", async () => {
    const a = await admins.super.post("/api/admin/products", { brandName: "X", productName: "Free", category: "Serums", volume: "1 ml", brandPrice: 0 });
    const b = await admins.super.post("/api/admin/products", { brandName: "X", productName: "Odd", category: "Gadgets", volume: "1 ml", brandPrice: 10 });
    eq([a.status, b.status], [400, 400], "both refused");
    return { price0: a.json?.error, category: b.json?.error };
  });

  await check(M, "3.4", "Admin hides a product: the shop refuses orders for it (409); re-publishing makes it orderable again", async () => {
    const c = await newCustomer();
    const h = await fetchPatch(admins.super, ctx.product2, { status: "HIDDEN" });
    eq(h.status, 200, `hide ${JSON.stringify(h.json)}`);
    const refused = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.product2, quantity: 1 }], address: ADDRESS } });
    eq(refused.status, 409, `hidden product order ${JSON.stringify(refused.json)}`);
    const p = await fetchPatch(admins.super, ctx.product2, { status: "PUBLISHED" });
    eq(p.status, 200, "republish");
    const ok = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.product2, quantity: 1 }], address: ADDRESS } });
    eq(ok.status, 200, `order after republish ${JSON.stringify(ok.json)}`);
    return { hiddenRefusal: refused.json?.error, afterRepublish: ok.json.orderId };
  });

  await check(M, "3.5", "Admin price edit reaches checkout: the shop prices the next order at the new price (never a client price)", async () => {
    const edit = await fetchPatch(admins.super, ctx.product2, { brandName: "E2E Brand", productName: "E2E Moisturiser", category: "Moisturizers", volume: "30 ml", brandPrice: 900, brandDiscount: 0 });
    eq(edit.status, 200, `edit ${JSON.stringify(edit.json)}`);
    const c = await newCustomer();
    const r = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.product2, quantity: 1, unitPrice: 1 }], total: 1, address: ADDRESS } });
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    eq(r.json.pricing.subtotal, 900, "server price used, not the client's 1");
    return { subtotal: r.json.pricing.subtotal, grandTotal: r.json.pricing.grandTotal };
  });

  await check(M, "3.6", "Admin catalogue list (GET /api/admin/products) returns the products the shop reads", async () => {
    const r = await admins.super.get("/api/admin/products");
    eq(r.status, 200, "list");
    assert(r.json.products.some((p) => p.id === ctx.productId), "main product listed");
    return { count: r.json.count };
  });
}

async function fetchPatch(session, id, body) {
  const { ADMIN_URL } = await import("../lib/env.mjs");
  const { ADMIN_BASE } = await import("../lib/clients.mjs");
  const res = await fetch(`${ADMIN_URL}${ADMIN_BASE}/api/admin/products/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json", Cookie: session.cookieHeader() }, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}

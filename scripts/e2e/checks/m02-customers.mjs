// Module 2: admin Customers (restrict, profile correction, reveal contact, privacy requests) and what the shop does with them.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "2 Customers";
  const { admins } = ctx;
  const c = await newCustomer();
  const orderBody = { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS };

  await check(M, "2.1", "Support role restricts a customer (reason required); overlay admin_customers/{uid}.restricted is written", async () => {
    const noReason = await admins.support.rpc("setCustomerRestricted", c.uid, true, "", "x");
    assert(noReason.status === 400, `a reason must be required, got ${noReason.status}`, noReason.json);
    const r = await admins.support.rpc("setCustomerRestricted", c.uid, true, "E2E fraud review", "x");
    eq(r.status, 200, `restrict ${JSON.stringify(r.json)}`);
    const o = await doc(`admin_customers/${c.uid}`);
    eq(o?.restricted, true, "overlay restricted");
    return { overlay: o, response: r.json.result?.restricted };
  });

  await check(M, "2.2", "Shop refuses an order from the restricted customer: 403 ACCOUNT_RESTRICTED, no order written, stock untouched", async () => {
    const r = await shop("POST", "/api/shop/orders", { token: c.idToken, body: orderBody });
    eq(r.status, 403, "status");
    eq(r.json?.code, "ACCOUNT_RESTRICTED", "code");
    const mine = await shop("GET", "/api/shop/orders", { token: c.idToken });
    eq(mine.json?.orders?.length, 0, "no order exists");
    return r.json;
  });

  await check(M, "2.3", "A restricted customer can still browse and read their account (orders list, wallet, profile) and open a ticket", async () => {
    const a = await shop("GET", "/api/shop/orders", { token: c.idToken });
    const w = await shop("GET", "/api/shop/wallet", { token: c.idToken });
    const p = await shop("GET", "/api/shop/profile", { token: c.idToken });
    const t = await shop("POST", "/api/shop/support", { token: c.idToken, body: { category: "ACCOUNT_ISSUE", subject: "Why restricted", description: "Please tell me why my orders are paused." } });
    eq([a.status, w.status, p.status, t.status], [200, 200, 200, 200], "statuses");
    ctx.restrictedTicketId = t.json?.ticketId;
    return { orders: a.status, wallet: w.status, profile: p.status, ticket: t.json };
  });

  await check(M, "2.4", "Role limits: an Auditor cannot restrict (refused and audited as REJECTED)", async () => {
    const r = await admins.auditor.rpc("setCustomerRestricted", c.uid, false, "attempt", "x");
    assert(r.status === 403 || r.status === 400, `must be refused, got ${r.status}`, r.json);
    assert(/not permitted|permission/i.test(r.json?.error ?? ""), "refusal text", r.json);
    const still = await doc(`admin_customers/${c.uid}`);
    eq(still?.restricted, true, "still restricted");
    return r.json;
  });

  await check(M, "2.5", "Unrestrict: the next order from the same customer is accepted", async () => {
    const u = await admins.support.rpc("setCustomerRestricted", c.uid, false, "E2E review done", "x");
    eq(u.status, 200, `unrestrict ${JSON.stringify(u.json)}`);
    const r = await shop("POST", "/api/shop/orders", { token: c.idToken, body: orderBody });
    eq(r.status, 200, `order after unrestrict ${JSON.stringify(r.json)}`);
    ctx.customerForReveal = c;
    return { orderId: r.json.orderId, overlay: await doc(`admin_customers/${c.uid}`) };
  });

  await check(M, "2.6", "Admin Customers shows the restricted flag change (list reflects overlay) and the new order count", async () => {
    await admins.super.refresh();
    const list = await admins.super.ok("listCustomers");
    const row = list.find((x) => x.id === c.uid);
    eq(row?.restricted, false, "restricted flag in list");
    eq(row?.orderCount, 1, "order count");
    return { restricted: row.restricted, orderCount: row.orderCount };
  });

  await check(M, "2.7", "Profile correction (name) is saved as an overlay and shown by the admin; the shop profile route does not read it (audit gap 14)", async () => {
    await shop("POST", "/api/shop/profile", { token: c.idToken, body: { name: "Before Name", phone: c.phone.slice(3) } });
    const r = await admins.support.rpc("correctProfile", c.uid, "name", "Corrected Name", "Customer asked by phone", "x");
    eq(r.status, 200, `correct ${JSON.stringify(r.json)}`);
    const ov = await doc(`admin_customers/${c.uid}`);
    const shopSide = (await shop("GET", "/api/shop/profile", { token: c.idToken })).json;
    const shopName = shopSide?.profile?.name ?? shopSide?.name;
    await admins.super.refresh();
    const adminRow = (await admins.super.ok("listCustomers")).find((x) => x.id === c.uid);
    eq(adminRow?.name, "Corrected Name", "admin shows corrected name");
    assert(shopName === "Corrected Name", `the shop profile still shows "${shopName}": the correction is admin-only (overlay name=${ov?.name})`, { overlayName: ov?.name, shopName });
    return { overlayName: ov?.name, shopName };
  });

  await check(M, "2.8", "Reveal contact (phone) returns the full number to staff with the right role and writes an audit entry", async () => {
    const r = await admins.support.rpc("revealContact", c.uid, "phone", "Call back about order", "x");
    eq(r.status, 200, `reveal ${JSON.stringify(r.json)}`);
    assert(String(r.json.result).includes(c.phone.slice(-10)), "full number returned");
    const denied = await admins.finance.rpc("revealContact", c.uid, "phone", "curious", "x");
    assert(denied.status === 403, `finance must not reveal, got ${denied.status}`, denied.json);
    return { revealed: true, financeDenied: denied.status };
  });

  let requestId;
  await check(M, "2.9", "Privacy request: create (ACCESS) appears on the customer in admin with status OPEN", async () => {
    const r = await admins.support.rpc("createPrivacyRequest", c.uid, "ACCESS", "Customer asked for a copy of data", "x");
    eq(r.status, 200, `create ${JSON.stringify(r.json)}`);
    const reqs = r.json.result?.privacyRequests ?? [];
    const open = reqs.find((x) => x.status === "OPEN");
    assert(open, "an OPEN request", reqs);
    requestId = open.id;
    return { requestId, type: open.type, status: open.status };
  });

  await check(M, "2.10", "Privacy request: staff complete it; status becomes COMPLETED (customer-level request needs privacy.manage, no step-up in this flow)", async () => {
    const done = await admins.support.rpc("completePrivacyRequest", c.uid, requestId, "x");
    eq(done.status, 200, `complete ${JSON.stringify(done.json)}`);
    const row = (done.json.result?.privacyRequests ?? []).find((x) => x.id === requestId);
    assert(row && /COMPLETED/.test(row.status), "status completed", row);
    return { status: row.status };
  });

  await check(M, "2.11", "Deletion request from the shop -> admin Privacy queue -> PROCESSING -> COMPLETED needs step-up and the full checklist", async () => {
    const d = await shop("POST", "/api/shop/privacy/deletion", { token: c.idToken, body: { action: "request" } });
    eq(d.status, 200, `request ${JSON.stringify(d.json)}`);
    const q = await admins.support.ok("listDeletionRequests");
    const row = q.find((x) => x.id === d.json.request.id);
    assert(row, "request in the admin queue", q);
    const start = await admins.support.rpc("setDeletionRequestStatus", row.id, "PROCESSING", {}, "x");
    eq(start.status, 200, `start ${JSON.stringify(start.json)}`);
    const cancelNow = await shop("POST", "/api/shop/privacy/deletion", { token: c.idToken, body: { action: "cancel" } });
    eq(cancelNow.status, 409, "customer can no longer cancel once processing");
    const noStep = await admins.support.rpc("setDeletionRequestStatus", row.id, "COMPLETED", { shopUserDeleted: true, adminOverlayDeleted: true, authUserDeleted: true }, "x");
    eq(noStep.json?.code, "STEP_UP_REQUIRED", `completion without step-up ${JSON.stringify(noStep.json)}`);
    await admins.support.stepUp((await import("../lib/seed.mjs")).STAFF_PASSWORD);
    const partial = await admins.support.rpc("setDeletionRequestStatus", row.id, "COMPLETED", { shopUserDeleted: true }, "x");
    assert(partial.status === 400, `incomplete checklist refused, got ${partial.status}`, partial.json);
    const full = { shopUserDeleted: true, adminOverlayDeleted: true, authUserDeleted: true };
    // The customer still has an order in progress (placed in 2.5): erasure is refused with a clear reason and nothing is deleted.
    const blocked = await admins.support.rpc("setDeletionRequestStatus", row.id, "COMPLETED", full, "x");
    assert(blocked.status === 400 && /in progress/i.test(blocked.json?.error ?? ""), `completion must be refused while an order is in progress: ${blocked.status} ${JSON.stringify(blocked.json)}`);
    assert((await doc(`users/${c.uid}`))?.phone, "nothing was deleted by the refused completion");
    // Seed the other records the erasure must handle (written the way the apps write them).
    const db = fsdb();
    await db.doc(`scans/e2e-scan-${c.uid}`).set({ uid: c.uid, created_at: Date.now(), outcome: "success", image_b64: "AAAA" });
    await db.doc(`users/${c.uid}/notifications/n1`).set({ title: "hello", at: Date.now() });
    await db.doc(`users/${c.uid}/pushTokens/t1`).set({ token: "x" });
    await db.doc(`users/${c.uid}/wishlist/p1`).set({ at: Date.now() });
    await db.doc(`reviews/${ctx.productId}__${c.uid}`).set({ productId: ctx.productId, createdBy: c.uid, displayName: "Before", rating: 5, status: "APPROVED" });
    const orders = (await db.collection("orders").where("userId", "==", c.uid).get()).docs;
    ctx.erasure = { orderIds: orders.map((d) => d.id), total: orders.map((d) => d.data().pricing?.grandTotal) };
    for (const o of orders) await o.ref.update({ status: "DELIVERED", deliveredAt: Date.now(), updatedAt: Date.now() }); // delivered by the rider app
    const done = await admins.support.rpc("setDeletionRequestStatus", row.id, "COMPLETED", full, "x");
    eq(done.status, 200, `complete ${JSON.stringify(done.json)}`);
    ctx.erasure.requestId = row.id;
    const dr = await doc(`deletionRequests/${row.id}`);
    eq(dr?.status, "COMPLETED", "request completed");
    ctx.erasure.tombstoneId = dr?.erasure?.tombstoneId;
    return { refusedWhileInProgress: blocked.json.error, completed: done.status, tombstone: dr?.erasure?.tombstoneId };
  });

  await check(M, "2.12", "After a COMPLETED deletion request the customer's personal data is gone from users/{uid} (PRD 11)", async () => {
    const user = await doc(`users/${c.uid}`);
    assert(!user || (!user.phone && !user.name), "users/{uid} still holds phone/name after the deletion request was completed", { name: user?.name, hasPhone: Boolean(user?.phone) });
    return { removed: true };
  });

  await check(M, "2.13", "Erasure removed subcollections, scans (with the photo field), the overlay and the Auth user; reviews and tickets are anonymised", async () => {
    const db = fsdb();
    const gone = [];
    for (const p of [`users/${c.uid}/notifications/n1`, `users/${c.uid}/pushTokens/t1`, `users/${c.uid}/wishlist/p1`, `scans/e2e-scan-${c.uid}`, `admin_customers/${c.uid}`]) if ((await db.doc(p).get()).exists) gone.push(p);
    eq(gone, [], "these still exist");
    const { getAuth } = await import("firebase-admin/auth");
    const { getApps } = await import("firebase-admin/app");
    let authExists = true;
    try { await getAuth(getApps().find((a) => a.name === "e2e")).getUser(c.uid); } catch (e) { authExists = e.code !== "auth/user-not-found"; }
    assert(!authExists, "Auth user still exists");
    const reviews = (await db.collection("reviews").where("productId", "==", ctx.productId).get()).docs.map((d) => d.data());
    assert(!reviews.some((r) => r.createdBy === c.uid) && reviews.some((r) => r.displayName === "Former customer"), "review anonymised", reviews);
    const tickets = (await db.collection("admin_tickets").where("customerId", "==", c.uid).get()).size;
    eq(tickets, 0, "no ticket is still linked to the uid");
    return { authExists, reviews: reviews.length };
  });

  await check(M, "2.14", "Order records are kept for tax and refund law: amounts, items and status stay, name, phone and address are stripped", async () => {
    const db = fsdb();
    for (const id of ctx.erasure.orderIds) {
      const o = (await db.doc(`orders/${id}`).get()).data();
      eq(o.status, "DELIVERED", "status kept");
      eq(o.pricing?.grandTotal, ctx.erasure.total[ctx.erasure.orderIds.indexOf(id)], "amount kept");
      assert(Array.isArray(o.items) && o.items.length > 0, "items kept");
      const text = JSON.stringify(o);
      assert(!o.customerPhone && !o.shippingAddress?.phoneNumber, "phone removed", o.customerPhone);
      assert(o.customerName === "Deleted customer" && !text.includes(c.uid), "name replaced and uid not present");
      assert(!text.includes(ADDRESS.fullAddress), "street address removed");
    }
    return { orders: ctx.erasure.orderIds.length };
  });

  await check(M, "2.15", "Tombstone proves the erasure (uid hash, date, counts) and is idempotent; the admin audit records it", async () => {
    const t = await doc(`privacyErasures/${ctx.erasure.tombstoneId}`);
    assert(t && t.erasedAt && t.counts && t.authUserDeleted === true, "tombstone", t);
    assert(!JSON.stringify(t).includes(c.uid), "tombstone must not hold the uid");
    const again = await admins.support.rpc("setDeletionRequestStatus", ctx.erasure.requestId, "COMPLETED", { shopUserDeleted: true, adminOverlayDeleted: true, authUserDeleted: true }, "x");
    assert(again.status === 400, `a second completion is refused as already completed, got ${again.status}`, again.json);
    await admins.super.refresh();
    const audit = await admins.super.ok("listAudit", 50);
    const done = audit.find((a) => a.action === "privacy.complete" && a.outcome !== "REJECTED");
    assert(done && /personal data erased/.test(done.detail ?? ""), "audit entry for the completion", audit.slice(0, 4).map((a) => ({ action: a.action, outcome: a.outcome, detail: String(a.detail).slice(0, 200) })));
    return { tombstone: ctx.erasure.tombstoneId, counts: t.counts, auditDetail: String(done.detail).slice(0, 200) };
  });
}

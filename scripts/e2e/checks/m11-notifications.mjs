// Module 11: Notifications Centre. Admin message (template + reason) -> shop internal route -> customer inbox API.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { ADDRESS, newCustomer } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "11 Notifications";
  const { admins } = ctx;
  const c = await newCustomer();
  const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
  const orderId = placed.json.orderId;
  const inbox = async () => (await shop("GET", "/api/shop/notifications", { token: c.idToken })).json;
  const base = await inbox();

  await check(M, "11.1", "Admin sends a template message about the customer's order: the customer inbox API shows it (title, unread count +1)", async () => {
    const before = (await inbox()).notifications.length;
    const r = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "return_update", relatedId: orderId, reason: "Customer asked for a status" }, "x");
    eq(r.status, 200, `send ${JSON.stringify(r.json)}`);
    const after = await inbox();
    eq(after.notifications.length, before + 1, "one more item");
    const n = after.notifications.find((x) => /Return update/.test(x.title ?? ""));
    assert(n, "item with the template title", after.notifications);
    return { result: r.json.result, item: n, unread: after.unreadCount };
  });

  await check(M, "11.2", "The same message for the same order is not sent twice (duplicate = true, inbox unchanged)", async () => {
    const before = (await inbox()).notifications.length;
    const r = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "return_update", relatedId: orderId, reason: "Second try" }, "x");
    eq(r.status, 200, `send ${JSON.stringify(r.json)}`);
    eq(r.json.result.duplicate, true, "duplicate");
    eq((await inbox()).notifications.length, before, "inbox unchanged");
    return r.json.result;
  });

  await check(M, "11.3", "Free text is not accepted: only templates (an unknown field or type is refused); a reason is required", async () => {
    const a = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "return_update", relatedId: orderId, reason: "x ok", body: "Custom marketing text" }, "x");
    const b = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "my_own_type", reason: "ok reason" }, "x");
    const d = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "refund_processed", relatedId: orderId, reason: "" }, "x");
    eq([a.status, b.status, d.status], [400, 400, 400], "all refused");
    return { custom: a.json.error, type: b.json.error, reason: d.json.error };
  });

  await check(M, "11.4", "An order that is not this customer's cannot be the subject (refused)", async () => {
    const other = await newCustomer();
    const o2 = await shop("POST", "/api/shop/orders", { token: other.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
    await admins.support.refresh();
    const r = await admins.support.rpc("sendCustomerNotification", { customerId: c.uid, type: "order_packed", relatedId: o2.json.orderId, reason: "wrong order test" }, "x");
    eq(r.status, 400, "refused");
    return r.json;
  });

  await check(M, "11.5", "Role limits: Finance and Auditor cannot send customer messages; the shop route refuses unsigned calls", async () => {
    const f = await admins.finance.rpc("sendCustomerNotification", { customerId: c.uid, type: "order_packed", relatedId: orderId, reason: "finance try" }, "x");
    const a = await admins.auditor.rpc("sendCustomerNotification", { customerId: c.uid, type: "order_packed", relatedId: orderId, reason: "auditor try" }, "x");
    eq([f.status, a.status], [403, 403], "roles");
    const { SHOP_URL } = await import("../lib/env.mjs");
    const raw = await fetch(`${SHOP_URL}/api/shop/internal/notify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uid: c.uid, type: "order_packed" }) });
    eq(raw.status, 401, "unsigned internal call");
    return { finance: f.status, auditor: a.status, unsigned: raw.status };
  });

  await check(M, "11.6", "Customer marks the notification read; the unread count drops", async () => {
    const n = await inbox();
    const ids = n.notifications.map((x) => x.id);
    const r = await shop("POST", "/api/shop/notifications/read", { token: c.idToken, body: { ids } });
    assert(r.status === 200, `read ${r.status} ${JSON.stringify(r.json)}`);
    const after = await inbox();
    eq(after.unreadCount, 0, "unread");
    return { before: n.unreadCount, after: after.unreadCount };
  });

  await check(M, "11.7", "Push delivery to the device (FCM) and alert acknowledgements", async () => {
    const { skip } = await import("../lib/harness.mjs");
    skip("Push was not run: no FCM credentials or device token exist in the emulator setup (the admin result reports pushSent false). Alert acknowledgement is admin-only by design (audit module 18).");
  });
}

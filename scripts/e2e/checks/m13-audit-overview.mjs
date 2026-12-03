// Module 13: Audit log, and the Overview / Analytics / Notifications-alert figures. Runs last: it reads what the earlier checks did.
import { assert, check, eq } from "../lib/harness.mjs";
import { col } from "../lib/fsdb.mjs";
import { shop } from "../lib/clients.mjs";
import { newCustomer } from "../lib/seed.mjs";

// [action, actor name, role, outcome, module] that the earlier checks must have produced.
const EXPECTED = [
  ["customer.restrict", "E2E Support Exec", "support", "SUCCESS", "2 Customers"],
  ["customer.unrestrict", "E2E Support Exec", "support", "SUCCESS", "2 Customers"],
  ["customer.restrict", "E2E Auditor", "auditor", "REJECTED", "2 Customers (refused attempt)"],
  ["customer.correct", "E2E Support Exec", "support", "SUCCESS", "2 Customers"],
  ["sensitive.reveal", "E2E Support Exec", "support", "SUCCESS", "2 Customers (reveal contact)"],
  ["privacy.request", "E2E Support Exec", "support", "SUCCESS", "2 Customers"],
  ["privacy.complete", "E2E Support Exec", "support", "SUCCESS", "2 Customers"],
  ["product.create", "E2E Super Admin", "super_admin", "SUCCESS", "3 Catalogue"],
  ["product.hide", "E2E Super Admin", "super_admin", "SUCCESS", "3 Catalogue"],
  ["product.update", "E2E Super Admin", "super_admin", "SUCCESS", "3 Catalogue"],
  ["order.note", "E2E Support Exec", "support", "SUCCESS", "4 Orders"],
  ["order.cancel", "E2E Super Admin", "super_admin", "SUCCESS", "4 Orders"],
  ["order.cancel", "E2E Operations", "operations", "REJECTED", "4 Orders (refused attempt)"],
  ["return.move", "E2E Support Exec", "support", "SUCCESS", "5 Returns"],
  ["refund.request", "E2E Support Exec", "support", "SUCCESS", "5 Refunds"],
  ["refund.approve", "E2E Finance Mgr", "finance", "SUCCESS", "5 Refunds"],
  ["refund.complete", "E2E Finance Mgr", "finance", "SUCCESS", "5 Refunds"],
  ["auth.step_up", "E2E Finance Mgr", "finance", "SUCCESS", "5 Refunds / 8 Coins"],
  ["ticket.assign", "E2E Support Exec", "support", "SUCCESS", "6 Support"],
  ["ticket.message", "E2E Support Exec", "support", "SUCCESS", "6 Support"],
  ["ticket.resolve", "E2E Support Exec", "support", "SUCCESS", "6 Support"],
  ["ticket.reopen", "E2E Support Exec", "support", "SUCCESS", "6 Support"],
  ["offer.create", "E2E Super Admin", "super_admin", "SUCCESS", "7 Offers"],
  ["offer.switch", "E2E Super Admin", "super_admin", "SUCCESS", "7 Offers"],
  ["flash.create", "E2E Super Admin", "super_admin", "SUCCESS", "7 Flash"],
  ["flash.switch", "E2E Super Admin", "super_admin", "SUCCESS", "7 Flash"],
  ["wallet.adjust", "E2E Finance Mgr", "finance", "SUCCESS", "8 Coins"],
  ["subscription.change", "E2E Support Exec", "support", "SUCCESS", "9 Subscriptions"],
  ["product.subscribable", "E2E Super Admin", "super_admin", "SUCCESS", "9 Subscriptions"],
  ["review.moderate", "E2E Support Exec", "support", "SUCCESS", "10 Reviews"],
  ["question.publish", "E2E Support Exec", "support", "SUCCESS", "10 Questions"],
  ["customer.notify", "E2E Support Exec", "support", "SUCCESS", "11 Notifications"],
  ["affiliate.review", "E2E Operations", "operations", "SUCCESS", "12 Affiliates"],
  ["affiliate.link", "E2E Operations", "operations", "SUCCESS", "12 Affiliates"],
];

export async function run(ctx) {
  const M = "13 Audit log and figures";
  const { admins } = ctx;
  const audit = await col("admin_audit", 5000);

  await check(M, "13.1", `Every admin mutation made by the earlier checks wrote an audit entry with the right actor and role (${EXPECTED.length} expected)`, async () => {
    const missing = EXPECTED.filter(([a, who, role, outcome]) => !audit.some((e) => e.action === a && e.actor === who && e.role === role && e.outcome === outcome));
    assert(missing.length === 0, `missing audit entries: ${missing.map((m) => `${m[0]} by ${m[1]} (${m[4]})`).join("; ")}`, { total: audit.length });
    return { entries: audit.length, expected: EXPECTED.length };
  });

  await check(M, "13.2", "Every entry has actor, role, action, entity, outcome, a timestamp and a correlation id; sign-ins are logged too", async () => {
    const bad = audit.filter((e) => !e.actor || !e.role || !e.action || !e.entity || !e.outcome || !e.at || !e.correlationId);
    assert(bad.length === 0, `${bad.length} entries are missing a field`, bad.slice(0, 2));
    assert(audit.some((e) => e.action === "auth.sign_in"), "sign-in logged");
    return { checked: audit.length };
  });

  await check(M, "13.3", "The actor is the signed-in session name, not what the browser sends: a call that names someone else is logged under the session", async () => {
    const r = await admins.support.rpc("setCustomerRestricted", "no-such-customer-id", true, "spoof test", "Mallory The Spoofer");
    const now = await col("admin_audit", 5000);
    assert(!now.some((e) => e.actor === "Mallory The Spoofer"), "a spoofed actor name was recorded");
    const mine = now.filter((e) => /spoof test/.test(`${e.detail ?? ""} ${e.reason ?? ""}`));
    assert(mine.every((e) => e.actor === "E2E Support Exec"), "entries use the session name", mine.map((e) => e.actor));
    return { status: r.status, matchingEntries: mine.length };
  });

  await check(M, "13.4", "Money and coin entries carry the amount in the detail (refund.complete, wallet.adjust)", async () => {
    const w = audit.find((e) => e.action === "wallet.adjust" && e.outcome === "SUCCESS");
    const r = audit.find((e) => e.action === "refund.complete");
    assert(/coins/.test(w.detail ?? "") && w.after, "wallet entry shows the coins and the balance", w);
    assert(r && /(₹|Cash refund|refund)/i.test(r.detail ?? ""), "refund entry shows the refund", r);
    return { wallet: { detail: w.detail, after: w.after }, refund: r.detail };
  });

  await check(M, "13.5", "Super Admin reads the trail through the rpc (listAudit) and finds entries by actor and action (searchAudit)", async () => {
    const list = await admins.super.ok("listAudit", 50);
    assert(list.length > 0, "listAudit returns entries");
    const found = await admins.super.ok("searchAudit", { actor: "E2E Finance Mgr", action: "wallet.adjust" });
    assert(found.length >= 1 && found.every((e) => e.actor === "E2E Finance Mgr"), "filtered by actor", found.length);
    return { listed: list.length, filtered: found.length };
  });

  await check(M, "13.6", "Read access: a Support Executive (no Audit module) cannot read the audit trail", async () => {
    const r = await admins.support.rpc("listAudit", 5);
    assert(r.status === 403, `support read the audit trail (HTTP ${r.status}): every role holds the Overview module, which opens the audit read (audit gap R2)`, r.status);
    return { status: r.status };
  });

  await check(M, "13.6b", "Read access: tickets, settlements and the staff list need their own module (Support cannot read settlements or integrations; the Auditor cannot read the staff-only support queue write paths); the Overview alone opens none", async () => {
    const denied = [];
    for (const [who, method] of [["support", "listSettlements"], ["support", "listIntegrations"], ["ops", "listAudit"], ["finance", "listStaff"], ["finance", "listAudit"]]) {
      const r = await admins[who].rpc(method);
      if (r.status !== 403) denied.push(`${who}:${method}:${r.status}`);
    }
    eq(denied, [], "these reads were not refused");
    const own = await admins.support.rpc("listTickets");
    eq(own.status, 200, "support still reads its own tickets");
    return { ok: true };
  });

  await check(M, "13.7", "Audit records cannot be changed through the console: no rpc method edits or deletes an entry", async () => {
    for (const m of ["deleteAudit", "editAudit", "clearAudit", "updateAudit"]) {
      const r = await admins.super.rpc(m, "x");
      eq(r.status, 404, `${m} must not exist`);
    }
    return { ok: true };
  });

  await check(M, "13.8", "Overview: getDailyMetrics order count for today equals the orders in the shop database, and GMV equals the sum of the totals of orders that are not cancelled", async () => {
    await admins.super.refresh();
    const m = await admins.super.ok("getDailyMetrics");
    const orders = await col("orders", 5000);
    const today = new Date().toISOString().slice(0, 10);
    const todays = orders.filter((o) => new Date(Number(o.createdAt)).toISOString().slice(0, 10) === today);
    const day = m[m.length - 1];
    eq(day.orders, todays.length, "order count");
    eq(day.gmv, todays.filter((o) => o.status !== "CANCELLED").reduce((s, o) => s + Number(o.pricing?.grandTotal ?? 0), 0), "gmv");
    return { orders: day.orders, gmv: day.gmv };
  });

  await check(M, "13.9", "Customers figure: the admin customer count equals the users documents; a new sign-up moves it by one", async () => {
    await admins.super.refresh();
    const before = (await admins.super.ok("listCustomers")).length;
    eq(before, (await col("users", 5000)).length, "equals users docs");
    await newCustomer();
    await admins.super.refresh();
    eq((await admins.super.ok("listCustomers")).length, before + 1, "+1 after sign-up");
    return { before, after: before + 1 };
  });

  await check(M, "13.10", "Customer-ops tiles follow the shop data: a new customer question raises 'pending questions' by one", async () => {
    await admins.super.refresh();
    const before = await admins.super.ok("customerOpsSummary");
    const c = await newCustomer();
    const q = await shop("POST", `/api/shop/products/${ctx.productId}/questions`, { token: c.idToken, body: { text: "Does this contain fragrance at all?" } });
    eq(q.status, 200, "question posted");
    await admins.super.refresh();
    const after = await admins.super.ok("customerOpsSummary");
    eq(after.pendingQuestions, before.pendingQuestions + 1, "pending questions +1");
    return { before: before.pendingQuestions, after: after.pendingQuestions };
  });

  await check(M, "13.11", "Notifications Centre alerts: a cancelled order shows as an ORDER alert; acknowledging needs alert.manage", async () => {
    const alerts = await admins.super.ok("listAlerts");
    const a = alerts.find((x) => x.category === "ORDER" && /cancel/i.test(x.trigger));
    assert(a, "cancelled-order alert present", alerts.map((x) => x.trigger));
    const ack = await admins.super.rpc("setAlertStatus", a.key, "ACKNOWLEDGED", "E2E Super Admin", "Seen", "x");
    eq(ack.status, 200, `ack ${JSON.stringify(ack.json)}`);
    const aud = await admins.auditor.rpc("setAlertStatus", a.key, "RESOLVED", "x", "no", "x");
    eq(aud.status, 403, "auditor cannot");
    return { key: a.key, trigger: a.trigger };
  });
}

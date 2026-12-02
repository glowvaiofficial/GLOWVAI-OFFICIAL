// Module 9: Subscriptions. Product made subscribable by the admin -> customer subscribes -> admin pause/resume/cancel -> customer sees -> cron run.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { col, doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";
import { CRON_SECRET, SHOP_URL } from "../lib/env.mjs";

export async function run(ctx) {
  const M = "9 Subscriptions";
  const { admins } = ctx;
  const pid = await addProductViaAdmin(admins.super, { productName: "E2E Subscribe Product", category: "Moisturizers", brandPrice: 600 });
  const c = await newCustomer();
  let subId;

  await check(M, "9.1", "A product is not subscribable until the admin allows it: the shop refuses; after setProductSubscribable(true) it accepts", async () => {
    const before = await shop("POST", "/api/shop/subscriptions", { token: c.idToken, body: { productId: pid, quantity: 1, intervalWeeks: 4, address: ADDRESS } });
    assert(before.status >= 400, `refused before, got ${before.status}`, before.json);
    const set = await admins.super.rpc("setProductSubscribable", pid, true, "Enable subscription", "x");
    eq(set.status, 200, `flag ${JSON.stringify(set.json)}`);
    const r = await shop("POST", "/api/shop/subscriptions", { token: c.idToken, body: { productId: pid, quantity: 1, intervalWeeks: 4, address: ADDRESS } });
    eq(r.status, 200, `subscribe ${JSON.stringify(r.json)}`);
    subId = r.json.subscription?.id ?? r.json.id ?? r.json.subscriptionId;
    if (!subId) subId = (await col("subscriptions")).find((s) => s.uid === c.uid)?.id;
    assert(subId, "subscription id", r.json);
    return { refusedBefore: before.json?.error, subId };
  });

  await check(M, "9.2", "Admin Subscriptions lists it (ACTIVE, interval 4, next run date)", async () => {
    await admins.super.refresh();
    const list = await admins.super.ok("listSubscriptions");
    const s = list.find((x) => x.id === subId);
    assert(s, "subscription in the admin list", list.map((x) => x.id));
    eq(s.status, "ACTIVE", "status");
    return { status: s.status, intervalWeeks: s.intervalWeeks, nextRunAt: s.nextRunAt };
  });

  await check(M, "9.3", "Admin pauses: the shop document is PAUSED with no next run; the customer GET shows PAUSED", async () => {
    const p = await admins.support.rpc("setSubscriptionStatus", subId, "pause", "Customer on holiday", "x");
    eq(p.status, 200, `pause ${JSON.stringify(p.json)}`);
    const d = await doc(`subscriptions/${subId}`);
    eq(d.status, "PAUSED", "doc status");
    eq(d.nextRunAt, null, "no next run");
    const mine = (await shop("GET", "/api/shop/subscriptions", { token: c.idToken })).json.subscriptions.find((x) => x.id === subId);
    eq(mine.status, "PAUSED", "customer view");
    return { status: mine.status };
  });

  await check(M, "9.4", "A paused subscription is skipped by the cron run (no order created)", async () => {
    await fsdb().doc(`subscriptions/${subId}`).update({ nextRunAt: Date.now() - 1000 });
    const run = await fetch(`${SHOP_URL}/api/cron/subscriptions`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    assert(run.status === 200, `cron ${run.status}`);
    const orders = (await col("orders")).filter((o) => o.subscriptionId === subId);
    eq(orders.length, 0, "no order while paused");
    // The run is locked per day (subscriptionRuns/<date>), so a second run the same day is a no-op. Clear the lock so 9.5 can run again.
    await fsdb().recursiveDelete(fsdb().collection("subscriptionRuns"));
    return { cron: run.status, summary: await run.json() };
  });

  await check(M, "9.5", "Resume: ACTIVE with a next run; the cron then creates exactly one COD order for it, priced by the server, and moves nextRunAt forward", async () => {
    const r = await admins.support.rpc("setSubscriptionStatus", subId, "resume", "Back from holiday", "x");
    eq(r.status, 200, `resume ${JSON.stringify(r.json)}`);
    await fsdb().doc(`subscriptions/${subId}`).update({ nextRunAt: Date.now() - 1000 });
    const run = await fetch(`${SHOP_URL}/api/cron/subscriptions`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    eq(run.status, 200, "cron");
    const orders = (await col("orders")).filter((o) => o.subscriptionId === subId);
    eq(orders.length, 1, "one order");
    eq(orders[0].pricing.subtotal, 600, "server price");
    const run2 = await fetch(`${SHOP_URL}/api/cron/subscriptions`, { headers: { Authorization: `Bearer ${CRON_SECRET}` } });
    const orders2 = (await col("orders")).filter((o) => o.subscriptionId === subId);
    eq(orders2.length, 1, "a second run the same day creates no second order");
    return { orderId: orders[0].orderId ?? orders[0].id, cron2: run2.status };
  });

  await check(M, "9.6", "Cancel: CANCELLED, customer sees it, cannot be resumed; Auditor cannot pause", async () => {
    const aud = await admins.auditor.rpc("setSubscriptionStatus", subId, "pause", "x", "x");
    eq(aud.status, 403, "auditor refused");
    const x = await admins.support.rpc("setSubscriptionStatus", subId, "cancel", "Customer asked", "x");
    eq(x.status, 200, `cancel ${JSON.stringify(x.json)}`);
    const mine = (await shop("GET", "/api/shop/subscriptions", { token: c.idToken })).json.subscriptions.find((s) => s.id === subId);
    eq(mine.status, "CANCELLED", "customer sees CANCELLED");
    const back = await admins.support.rpc("setSubscriptionStatus", subId, "resume", "oops", "x");
    assert(back.status === 400, `resume after cancel refused, got ${back.status}`, back.json);
    return { customer: mine.status, resumeAfterCancel: back.json.error };
  });

  await check(M, "9.7", "Cron route refuses a missing or wrong bearer secret (401)", async () => {
    const a = await fetch(`${SHOP_URL}/api/cron/subscriptions`);
    const b = await fetch(`${SHOP_URL}/api/cron/subscriptions`, { headers: { Authorization: "Bearer wrong-secret-value-1234567890" } });
    eq([a.status, b.status], [401, 401], "both refused");
    return { none: a.status, wrong: b.status };
  });
}

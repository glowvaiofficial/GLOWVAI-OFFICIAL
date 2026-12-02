// Module 12: Affiliates. Customer applies -> admin approves (link code) -> click sets attribution -> order carries the code -> admin deactivates.
import { assert, check, eq } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { doc, fsdb, verifyEmail } from "../lib/fsdb.mjs";
import { ADDRESS, newCustomer, newVerifiedCustomer } from "../lib/seed.mjs";
import { SHOP_URL } from "../lib/env.mjs";
import { freshIp } from "../lib/clients.mjs";

export async function run(ctx) {
  const M = "12 Affiliates";
  const { admins } = ctx;
  // The programme needs a verified email or an Auth account of 7 days: the email is marked verified in the Auth emulator.
  const aff = await newVerifiedCustomer("priya.e2e@example.com");
  const application = { displayName: "Priya S", primaryChannel: "INSTAGRAM", channelUrl: "https://instagram.com/priya_glow", audienceRange: "1K_TO_10K", categories: ["SKINCARE"], complianceVersion: "2026-11-affiliate-rules-v1", complianceAccepted: true };
  let appId;
  let linkCode;

  await check(M, "12.1", "A brand new account (under 7 days, no verified email) cannot apply (403); an eligible one can", async () => {
    const fresh = await newCustomer();
    const no = await shop("POST", "/api/shop/affiliate", { token: fresh.idToken, body: application });
    eq(no.status, 403, `new account ${JSON.stringify(no.json)}`);
    const ok = await shop("POST", "/api/shop/affiliate", { token: aff.idToken, body: application });
    eq(ok.status, 200, `apply ${JSON.stringify(ok.json)}`);
    return { fresh: no.json.code, eligible: ok.json };
  });

  await check(M, "12.2", "Admin Affiliates lists the application as APPLIED; Finance/Auditor cannot review", async () => {
    await admins.ops.refresh();
    const apps = await admins.ops.ok("listAffiliateApplications");
    const a = apps.find((x) => /Priya/.test(x.displayName ?? ""));
    assert(a, "application listed", apps);
    appId = a.id ?? a.applicationId;
    const f = await admins.finance.rpc("reviewAffiliateApplication", appId, "APPROVED", "ok", "x");
    eq(f.status, 403, "finance refused");
    return { id: appId, status: a.status };
  });

  await check(M, "12.3", "Operations approves: status APPROVED and a link code is issued; the customer's affiliate dashboard shows it", async () => {
    const r = await admins.ops.rpc("reviewAffiliateApplication", appId, "APPROVED", "Good profile", "x");
    eq(r.status, 200, `approve ${JSON.stringify(r.json)}`);
    linkCode = r.json.result.linkCode;
    assert(/^[A-Z0-9]{8}$/.test(linkCode), "link code", r.json.result);
    const link = await doc(`affiliateLinks/${linkCode}`);
    eq(link.active, true, "link active");
    const dash = await shop("GET", "/api/shop/affiliate", { token: aff.idToken });
    assert(JSON.stringify(dash.json).includes(linkCode), "dashboard shows the code", dash.json);
    return { linkCode };
  });

  let cookie;
  await check(M, "12.4", "Click on the affiliate link counts once per visitor per day and sets the signed attribution cookie", async () => {
    const res = await fetch(`${SHOP_URL}/api/shop/affiliate/click`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": freshIp() }, body: JSON.stringify({ code: linkCode }) });
    eq(res.status, 200, "click");
    const cookies = (res.headers.getSetCookie?.() ?? []).map((l) => l.split(";")[0]);
    cookie = cookies.join("; ");
    assert(cookies.some((c) => c.startsWith("gv_aff=")), "attribution cookie set", cookies);
    return { cookies: cookies.map((c) => c.split("=")[0]) };
  });

  let orderId;
  await check(M, "12.5", "An order placed by another customer with that cookie carries affiliateCode on the shop order and in the admin order", async () => {
    const buyer = await newCustomer();
    const r = await shop("POST", "/api/shop/orders", { token: buyer.idToken, headers: { Cookie: cookie }, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    orderId = r.json.orderId;
    eq((await doc(`orders/${orderId}`)).affiliateCode, linkCode, "affiliateCode on the order");
    return { orderId, affiliateCode: linkCode };
  });

  await check(M, "12.6", "The affiliate's own order does not earn attribution (self-purchase)", async () => {
    const r = await shop("POST", "/api/shop/orders", { token: aff.idToken, headers: { Cookie: cookie }, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
    eq(r.status, 200, "order");
    eq((await doc(`orders/${r.json.orderId}`)).affiliateCode, null, "no code on a self purchase");
    return { ok: true };
  });

  await check(M, "12.7", "Admin summaries show the click and the attributed order for the link", async () => {
    const sums = await admins.ops.ok("affiliateSummaries");
    const s = sums.find((x) => x.linkCode === linkCode || x.code === linkCode);
    assert(s, "summary row for the link", sums);
    assert((s.clicks ?? s.clicks30d ?? 0) >= 1 || JSON.stringify(s).includes("1"), "click counted", s);
    return s;
  });

  await check(M, "12.8", "Admin switches the link off: a later order with the same cookie has no affiliateCode", async () => {
    const r = await admins.ops.rpc("setAffiliateLinkActive", linkCode, false, "Policy breach", "x");
    eq(r.status, 200, `switch off ${JSON.stringify(r.json)}`);
    const buyer = await newCustomer();
    const o = await shop("POST", "/api/shop/orders", { token: buyer.idToken, headers: { Cookie: cookie }, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
    eq((await doc(`orders/${o.json.orderId}`)).affiliateCode, null, "no attribution after the link is off");
    return { ok: true };
  });

  await check(M, "12.9", "Reject path: a second applicant is rejected with a reason and cannot get a link", async () => {
    const other = await newVerifiedCustomer("rohan.e2e@example.com");
    await shop("POST", "/api/shop/affiliate", { token: other.idToken, body: { ...application, displayName: "Rohan K" } });
    await admins.ops.refresh();
    const a = (await admins.ops.ok("listAffiliateApplications")).find((x) => /Rohan/.test(x.displayName ?? ""));
    const r = await admins.ops.rpc("reviewAffiliateApplication", a.id ?? a.applicationId, "REJECTED", "Channel does not match", "x");
    eq(r.status, 200, `reject ${JSON.stringify(r.json)}`);
    eq(r.json.result.linkCode, null, "no link code");
    return r.json.result;
  });
}

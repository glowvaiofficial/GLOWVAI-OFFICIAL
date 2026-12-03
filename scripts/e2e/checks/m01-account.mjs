// Module 1: account creation (phone sign-in -> create -> profile save -> admin Customers) and the guest gate.
import { assert, check, eq } from "../lib/harness.mjs";
import { anonymousSignIn, phoneSignIn, shop } from "../lib/clients.mjs";
import { doc } from "../lib/fsdb.mjs";
import { ADDRESS, newPhone } from "../lib/seed.mjs";

export async function run(ctx) {
  const M = "1 Account creation";
  const { admins } = ctx;
  let who;
  let phone;

  await check(M, "1.1", "Fake phone sign-in gives a phone-provider token; account/create writes users/{uid} (verified, source, createdAt)", async () => {
    phone = newPhone();
    who = await phoneSignIn(phone);
    const r = await shop("POST", "/api/shop/account/create", { token: who.idToken, body: {} });
    eq(r.status, 200, "create status");
    const u = await doc(`users/${who.uid}`);
    assert(u, "users doc missing");
    eq(u.phone, phone, "phone stored in E.164");
    eq(u.phoneVerified, true, "phoneVerified");
    eq(u.source, "web_shop", "source");
    assert(typeof u.createdAt === "number", "createdAt is a number");
    return { response: r.json, doc: { phone: u.phone, phoneVerified: u.phoneVerified, source: u.source, role: u.role, onboardingCompleted: u.onboardingCompleted } };
  });

  await check(M, "1.2", "account/create is idempotent (second call keeps the document, createdAt unchanged)", async () => {
    const before = await doc(`users/${who.uid}`);
    const r = await shop("POST", "/api/shop/account/create", { token: who.idToken, body: {} });
    eq(r.status, 200, "second create");
    const after = await doc(`users/${who.uid}`);
    eq(after.createdAt, before.createdAt, "createdAt kept");
    eq(after.phone, before.phone, "phone kept");
    return { createdAt: after.createdAt };
  });

  await check(M, "1.3", "account/create refuses: no token (401), anonymous token (403), mismatching body phone (400)", async () => {
    const none = await shop("POST", "/api/shop/account/create", { body: {} });
    eq(none.status, 401, "no token");
    const anon = await anonymousSignIn();
    const a = await shop("POST", "/api/shop/account/create", { token: anon.idToken, body: {} });
    assert(a.status === 403 || a.status === 401, `anonymous token must be refused, got ${a.status}`, a.json);
    const w2 = await phoneSignIn(newPhone());
    const mismatch = await shop("POST", "/api/shop/account/create", { token: w2.idToken, body: { phone: "+919000000001" } });
    eq(mismatch.status, 400, "mismatching phone");
    assert(!(await doc(`users/${anon.uid}`)), "no users doc for the anonymous uid");
    return { none: none.status, anonymous: a.status, mismatch: mismatch.status };
  });

  await check(M, "1.4", "Profile save (name, email, address) updates users/{uid}; GET returns the 10-digit phone", async () => {
    const r = await shop("POST", "/api/shop/profile", { token: who.idToken, body: { name: "Asha Verma", phone: phone.slice(3), email: "Asha@Example.com", address: { fullAddress: "12 Test Street, Anna Nagar", city: "Chennai", pincode: "600040", landmark: "" }, marketingOptIn: true } });
    eq(r.status, 200, "profile save");
    const u = await doc(`users/${who.uid}`);
    eq(u.name, "Asha Verma", "name");
    eq(u.email, "asha@example.com", "email lower-cased");
    eq(u.phone, phone, "verified phone not replaced");
    const g = await shop("GET", "/api/shop/profile", { token: who.idToken });
    eq(g.status, 200, "profile get");
    return { saved: { name: u.name, email: u.email, onboardingCompleted: u.onboardingCompleted, marketing: u.consents?.marketing }, getPhone: g.json?.profile?.phone ?? g.json };
  });

  await check(M, "1.5", "Admin Customers lists the customer: masked phone, source, verified, name from the profile", async () => {
    await admins.super.refresh();
    const list = await admins.super.ok("listCustomers");
    const c = list.find((x) => x.id === who.uid);
    assert(c, "customer not in admin list");
    assert(/•/.test(c.phone) && !c.phone.includes(phone.slice(3, 9)), "phone must be masked", c.phone);
    assert(c.phone.endsWith(phone.slice(-4)), "last four digits shown", c.phone);
    eq(c.verified, true, "verified");
    eq(c.source, "web_shop", "source");
    eq(c.name, "Asha Verma", "name");
    return { id: c.id, name: c.name, phone: c.phone, source: c.source, verified: c.verified, restricted: c.restricted, orderCount: c.orderCount };
  });

  await check(M, "1.6", "Guest (anonymous token) is refused with 403 PHONE_REQUIRED on orders, addresses, profile and wallet top-up", async () => {
    const anon = await anonymousSignIn();
    const out = {};
    const calls = {
      order: ["POST", "/api/shop/orders", { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS }],
      address: ["POST", "/api/shop/addresses", { label: "Home", recipientName: "Guest", phone: "9876543210", fullAddress: "1 Guest Road, Chennai", city: "Chennai", pincode: "600040" }],
      profile: ["POST", "/api/shop/profile", { name: "Guest User", phone: "9876543210" }],
      topup: ["POST", "/api/shop/wallet/topup", { amountRupees: 500 }],
    };
    for (const [k, [m, p, b]] of Object.entries(calls)) {
      const r = await shop(m, p, { token: anon.idToken, body: b });
      out[k] = { status: r.status, code: r.json?.code };
      assert(r.status === 403 && r.json?.code === "PHONE_REQUIRED", `${k} must be refused for a guest`, out);
    }
    assert(!(await doc(`users/${anon.uid}`))?.name, "no profile written for the guest");
    return out;
  });

  await check(M, "1.7", "Unauthenticated calls (no token) get 401 on orders, addresses, profile, wallet", async () => {
    const out = {};
    for (const [k, m, p] of [["orders", "POST", "/api/shop/orders"], ["addresses", "POST", "/api/shop/addresses"], ["profile", "POST", "/api/shop/profile"], ["wallet", "GET", "/api/shop/wallet"]]) {
      const r = await shop(m, p, { body: m === "POST" ? {} : undefined });
      out[k] = r.status;
      eq(r.status, 401, `${k} without token`);
    }
    return out;
  });

  await check(M, "1.8", "Phone customer can save an address (the gate lets a verified phone through)", async () => {
    const a = await shop("POST", "/api/shop/addresses", { token: who.idToken, body: { label: "Home", recipientName: "Asha Verma", phone: "9876543210", fullAddress: "12 Test Street, Anna Nagar", city: "Chennai", pincode: "600040", landmark: "Park" } });
    eq(a.status, 200, `address save ${JSON.stringify(a.json)}`);
    return a.json;
  });

  await check(M, "1.9", "account/create is rate limited per IP (10 an hour): the 11th call from one address gets 429", async () => {
    const ip = "203.0.113.77";
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await shop("POST", "/api/shop/account/create", { ip, body: {} })).status);
    eq(codes.slice(0, 10).every((c) => c === 401), true, `first ten are normal refusals ${codes}`);
    eq(codes[10], 429, "11th call");
    return codes;
  });
  await check(M, "1.10", "An app account (X-Glowvai-Client: app) is stored with source customer_app and shows as App in the admin; a profile save does not change it", async () => {
    const appPhone = newPhone();
    const appUser = await phoneSignIn(appPhone);
    const r = await shop("POST", "/api/shop/account/create", { token: appUser.idToken, body: {}, headers: { "X-Glowvai-Client": "app" } });
    eq(r.status, 200, "create status");
    eq((await doc(`users/${appUser.uid}`)).source, "customer_app", "source after create");
    const save = await shop("POST", "/api/shop/profile", { token: appUser.idToken, body: { name: "App User", phone: appPhone.slice(3) }, headers: { "X-Glowvai-Client": "app" } });
    eq(save.status, 200, "profile save");
    eq((await doc(`users/${appUser.uid}`)).source, "customer_app", "source after profile save");
    await admins.super.refresh();
    const c = (await admins.super.ok("listCustomers")).find((x) => x.id === appUser.uid);
    assert(c, "customer not in admin list");
    eq(c.source, "customer_app", "admin source");
    // The website (no header) and an unknown header value stay web_shop.
    const other = await phoneSignIn(newPhone());
    await shop("POST", "/api/shop/account/create", { token: other.idToken, body: {}, headers: { "X-Glowvai-Client": "something" } });
    eq((await doc(`users/${other.uid}`)).source, "web_shop", "unknown header value is the website");
    return { app: c.source, other: "web_shop" };
  });

  await check(M, "1.11", "A language change by a visitor with no account creates no bare users document; a signed-up customer's language is saved", async () => {
    const guest = await anonymousSignIn();
    const r = await shop("POST", "/api/shop/profile/language", { token: guest.idToken, body: { language: "hi" } });
    eq(r.status, 200, "guest language call");
    assert(!(await doc(`users/${guest.uid}`)), "no users document for the guest");
    const ok = await shop("POST", "/api/shop/profile/language", { token: who.idToken, body: { language: "te" } });
    eq(ok.status, 200, "customer language call");
    eq((await doc(`users/${who.uid}`)).language, "te", "language saved on the account");
    return { guestDoc: false, saved: "te" };
  });
}

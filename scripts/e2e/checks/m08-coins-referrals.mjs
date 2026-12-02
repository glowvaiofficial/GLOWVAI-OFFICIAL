// Module 8: Referrals and Coins; Wallet and gift cards. Admin coin adjustment (ledger, step-up) -> shop wallet; referral flow.
import { createHmac } from "node:crypto";
import { assert, check, eq, skip } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { col, doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, STAFF_PASSWORD, addProductViaAdmin, newCustomer } from "../lib/seed.mjs";
import { INTERNAL_API_SECRET, SHOP_URL } from "../lib/env.mjs";

async function signedPost(path, bodyObj) {
  const body = JSON.stringify(bodyObj);
  const ts = String(Date.now());
  const sig = createHmac("sha256", INTERNAL_API_SECRET).update(`${ts}.${body}`).digest("hex");
  const res = await fetch(`${SHOP_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "x-glowvai-timestamp": ts, "x-glowvai-signature": sig }, body });
  return { status: res.status, json: await res.json().catch(() => null) };
}

export async function run(ctx) {
  const M = "8 Coins, Wallet, Referrals";
  const { admins } = ctx;
  const c = await newCustomer();
  const pid = await addProductViaAdmin(admins.super, { productName: "E2E Coin Product", category: "Serums", brandPrice: 1000 });

  await check(M, "8.1", "New customer: admin getWallet and shop /api/shop/coins both start at 0", async () => {
    const w = await admins.finance.ok("getWallet", c.uid);
    const s = await shop("GET", "/api/shop/coins", { token: c.idToken });
    eq(s.json.coins.balance, 0, "shop balance");
    return { admin: w.balance ?? w, shop: s.json.coins.balance };
  });

  await check(M, "8.2", "Coin credit needs Finance/Super and a recent password confirmation: Support refused, no step-up -> STEP_UP_REQUIRED", async () => {
    const sup = await admins.support.rpc("adjustCoins", c.uid, "CREDIT", 200, "Goodwill for late parcel", "e2e-req-0001", "x");
    assert(sup.status === 403, `support refused, got ${sup.status}`, sup.json);
    await admins.finance.lock();
    const early = await admins.finance.rpc("adjustCoins", c.uid, "CREDIT", 200, "Goodwill for late parcel", "e2e-req-0001", "x");
    eq(early.json?.code, "STEP_UP_REQUIRED", `no step-up ${JSON.stringify(early.json)}`);
    return { support: sup.status, noStepUp: early.json.code };
  });

  await check(M, "8.3", "Credit 200 coins with step-up: ledger entry ADMIN_ADJUSTMENT written with the staff name; same request key again changes nothing", async () => {
    await admins.finance.stepUp(STAFF_PASSWORD);
    const r = await admins.finance.rpc("adjustCoins", c.uid, "CREDIT", 200, "Goodwill for late parcel", "e2e-req-0001", "x");
    eq(r.status, 200, `credit ${JSON.stringify(r.json)}`);
    eq(r.json.result, { duplicate: false, balance: 200 }, "result");
    const again = await admins.finance.rpc("adjustCoins", c.uid, "CREDIT", 200, "Goodwill for late parcel", "e2e-req-0001", "x");
    eq(again.json.result, { duplicate: true, balance: 200 }, "repeat is a no-op");
    const ledger = await col(`wallets/${c.uid}/ledger`);
    eq(ledger.length, 1, "one ledger entry");
    eq(ledger[0].actor, "E2E Finance Mgr", "actor");
    return { entry: { type: ledger[0].type, source: ledger[0].source, amount: ledger[0].amount, balanceAfter: ledger[0].balanceAfter, actor: ledger[0].actor } };
  });

  await check(M, "8.4", "Shop wallet and coins API show 200; history shows the entry without the staff name", async () => {
    const s = await shop("GET", "/api/shop/coins", { token: c.idToken });
    eq(s.json.coins.balance, 200, "balance");
    const w = await shop("GET", "/api/shop/wallet", { token: c.idToken });
    eq(w.status, 200, "wallet route");
    assert(!JSON.stringify(s.json).includes("E2E Finance Mgr") && !JSON.stringify(w.json).includes("E2E Finance Mgr"), "staff name must not reach the customer");
    const adminView = await admins.finance.ok("getWallet", c.uid);
    return { shopBalance: s.json.coins.balance, wallet: w.json.wallet, history: s.json.coins.history.map((h) => ({ source: h.source, signed: h.signed, reason: h.reason })), admin: adminView.balance ?? adminView };
  });

  await check(M, "8.5", "Debit 50 -> 150; a debit larger than the balance is refused and changes nothing", async () => {
    const d = await admins.finance.rpc("adjustCoins", c.uid, "DEBIT", 50, "Reverse goodwill", "e2e-req-0002", "x");
    eq(d.status, 200, `debit ${JSON.stringify(d.json)}`);
    eq(d.json.result.balance, 150, "balance");
    const big = await admins.finance.rpc("adjustCoins", c.uid, "DEBIT", 5000, "Too much", "e2e-req-0003", "x");
    assert(big.status === 400, `over-debit refused, got ${big.status}`, big.json);
    eq((await shop("GET", "/api/shop/coins", { token: c.idToken })).json.coins.balance, 150, "shop balance");
    return { debit: d.json.result, overDebit: big.json.error };
  });

  await check(M, "8.6", "Checkout redeems coins: 100 coins off a 1000 bag (cap 20% = 200): balance 150 -> 50, pricing.coinsRedeemed 100; over the cap refused", async () => {
    const over = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: pid, quantity: 1 }], address: ADDRESS, coinsToRedeem: 201 } });
    assert(over.status === 409 || over.status === 400, `over cap refused, got ${over.status}`, over.json);
    const r = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: pid, quantity: 1 }], address: ADDRESS, coinsToRedeem: 100 } });
    eq(r.status, 200, `order ${JSON.stringify(r.json)}`);
    eq(r.json.pricing.coinsRedeemed, 100, "coins redeemed");
    eq((await shop("GET", "/api/shop/coins", { token: c.idToken })).json.coins.balance, 50, "balance after");
    ctx.coinOrder = r.json.orderId;
    return { overCap: over.json.error, pricing: r.json.pricing };
  });

  await check(M, "8.7", "Admin cancels that order: the 100 coins return to the wallet once (ledger ORDER_CANCELLED)", async () => {
    await admins.super.ok("cancelOrder", ctx.coinOrder, "Coin return test", "x");
    eq((await shop("GET", "/api/shop/coins", { token: c.idToken })).json.coins.balance, 150, "balance restored");
    const ledger = await col(`wallets/${c.uid}/ledger`);
    eq(ledger.filter((l) => l.source === "ORDER_CANCELLED").length, 1, "one return entry");
    return { balance: 150 };
  });

  // ---- Referral
  const referrer = await newCustomer();
  const referee = await newCustomer();
  let code;
  await check(M, "8.8", "Referral: referrer GET /api/shop/referral creates a code; referee applies it once (second code refused); self-referral refused", async () => {
    const g = await shop("GET", "/api/shop/referral", { token: referrer.idToken });
    eq(g.status, 200, "get");
    code = g.json.referral.code;
    assert(/^[A-Z0-9]{8}$/.test(code), "code shape", code);
    const own = await shop("POST", "/api/shop/referral/apply", { token: referrer.idToken, body: { code } });
    eq(own.status, 400, "self referral");
    const a = await shop("POST", "/api/shop/referral/apply", { token: referee.idToken, body: { code } });
    eq(a.status, 200, `apply ${JSON.stringify(a.json)}`);
    const again = await shop("POST", "/api/shop/referral/apply", { token: referee.idToken, body: { code } });
    eq(again.status, 400, "second apply");
    return { code, selfReferral: own.json.error, second: again.json.error };
  });

  await check(M, "8.9", "Admin Referrals lists the referee/referrer link", async () => {
    await admins.super.refresh();
    const list = await admins.super.ok("listReferrals");
    assert(list.length >= 1, "at least one referral row", list);
    return { rows: list.length, sample: list[0] };
  });

  let refOrder;
  await check(M, "8.10", "Reward not given before the first order is delivered; after delivery the signed internal route grants 50 + 50 coins exactly once", async () => {
    const o = await shop("POST", "/api/shop/orders", { token: referee.idToken, body: { paymentMethod: "COD", items: [{ productId: pid, quantity: 1 }], address: ADDRESS } });
    eq(o.status, 200, "referee order");
    refOrder = o.json.orderId;
    const early = await signedPost("/api/shop/internal/growth/referral-rewards", { orderId: refOrder, actor: "GlowVai system" });
    eq(early.json?.reason, "NOT_DELIVERED", `before delivery ${JSON.stringify(early.json)}`);
    await fsdb().doc(`orders/${refOrder}`).update({ status: "DELIVERED", deliveredAt: Date.now(), updatedAt: Date.now() });
    const grant = await signedPost("/api/shop/internal/growth/referral-rewards", { orderId: refOrder, actor: "GlowVai system" });
    eq(grant.json?.granted, true, `grant ${JSON.stringify(grant.json)}`);
    const again = await signedPost("/api/shop/internal/growth/referral-rewards", { orderId: refOrder, actor: "GlowVai system" });
    eq(again.json?.granted, false, "second call grants nothing");
    const a = (await shop("GET", "/api/shop/coins", { token: referee.idToken })).json.coins.balance;
    const b = (await shop("GET", "/api/shop/coins", { token: referrer.idToken })).json.coins.balance;
    eq([a, b], [50, 50], "balances");
    return { referee: a, referrer: b, second: again.json.reason };
  });

  await check(M, "8.11", "Reward is granted automatically when the order becomes DELIVERED (no manual call)", async () => {
    // A second referral pair; the order is delivered the same way as above, then we only wait. Nothing in the shop or the admin
    // calls the reward route on delivery (code search: the only caller of grantReferralRewards is the signed internal route).
    const r2 = await newCustomer();
    const f2 = await newCustomer();
    const code2 = (await shop("GET", "/api/shop/referral", { token: r2.idToken })).json.referral.code;
    await shop("POST", "/api/shop/referral/apply", { token: f2.idToken, body: { code: code2 } });
    const o = await shop("POST", "/api/shop/orders", { token: f2.idToken, body: { paymentMethod: "COD", items: [{ productId: pid, quantity: 1 }], address: ADDRESS } });
    await fsdb().doc(`orders/${o.json.orderId}`).update({ status: "DELIVERED", deliveredAt: Date.now(), updatedAt: Date.now() });
    await new Promise((r) => setTimeout(r, 3000));
    const bal = (await shop("GET", "/api/shop/coins", { token: f2.idToken })).json.coins.balance;
    eq(bal, 50, `referee balance ${bal}: no reward was granted on delivery; nothing calls the reward route`);
    return { bal };
  });

  await check(M, "8.12", "Wallet top-up without Razorpay: clear error, no coins or ledger written", async () => {
    const t = await shop("POST", "/api/shop/wallet/topup", { token: c.idToken, body: { amountRupees: 500 } });
    assert(t.status >= 400 && t.status < 600, `expected an error status, got ${t.status}`, t.json);
    const bal = (await shop("GET", "/api/shop/coins", { token: c.idToken })).json.coins.balance;
    eq(bal, 150, "balance unchanged");
    return { status: t.status, error: t.json?.error };
  });

  await check(M, "8.13", "Wallet top-up through Razorpay and gift-card purchase end to end", async () => {
    skip("Not run: needs Razorpay (keys and API). Also, the admin has no gift-card screen or method, so there is no admin side to connect for gift cards.");
  });
}

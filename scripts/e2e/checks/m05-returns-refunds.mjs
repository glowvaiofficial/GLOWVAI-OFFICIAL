// Module 5: Returns and Refunds. A delivered, cash-paid order (delivery and cash collection are simulated on the shop order,
// as the vendor and rider apps would write them) -> customer return -> admin Returns -> refund through Finance -> customer view.
import { assert, check, eq, skip } from "../lib/harness.mjs";
import { shop } from "../lib/clients.mjs";
import { col, doc, fsdb } from "../lib/fsdb.mjs";
import { ADDRESS, STAFF_PASSWORD, newCustomer } from "../lib/seed.mjs";
import { createHmac } from "node:crypto";
import { ADMIN_URL, INTERNAL_API_SECRET, SHOP_URL } from "../lib/env.mjs";

async function deliveredOrder(ctx, c, over = {}) {
  const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
  if (placed.status !== 200) throw new Error(`order failed ${JSON.stringify(placed.json)}`);
  const id = placed.json.orderId;
  const now = Date.now();
  const o = await doc(`orders/${id}`);
  await fsdb().doc(`orders/${id}`).update({
    status: "DELIVERED",
    deliveredAt: now,
    updatedAt: now,
    "payment.status": "PAID",
    "payment.paidAt": now,
    events: [...o.events, { at: now, actor: "Rider", event: "Delivered", status: "DELIVERED" }],
    ...over,
  });
  return id;
}

export async function run(ctx) {
  const M = "5 Returns and Refunds";
  const { admins } = ctx;
  const c = await newCustomer();
  let orderId;
  let returnId;
  const requestId = `req-${Date.now()}-e2e0001`;

  await check(M, "5.1", "Customer cannot request a return on an order that is not delivered (409)", async () => {
    const placed = await shop("POST", "/api/shop/orders", { token: c.idToken, body: { paymentMethod: "COD", items: [{ productId: ctx.productId, quantity: 1 }], address: ADDRESS } });
    const r = await shop("POST", "/api/shop/returns", { token: c.idToken, body: { orderId: placed.json.orderId, requestId, type: "RETURN", reason: "DAMAGED", items: [{ productId: ctx.productId, quantity: 1 }] } });
    eq(r.status, 409, `status ${JSON.stringify(r.json)}`);
    return r.json;
  });

  await check(M, "5.2", "Customer requests a return on a delivered order: 201, status REQUESTED, item lock stops a duplicate", async () => {
    orderId = await deliveredOrder(ctx, c);
    const body = { orderId, requestId: `${requestId}-b`, type: "RETURN", reason: "DAMAGED", note: "Bottle cracked", items: [{ productId: ctx.productId, quantity: 1 }] };
    const r = await shop("POST", "/api/shop/returns", { token: c.idToken, body });
    eq(r.status, 201, `create ${JSON.stringify(r.json)}`);
    returnId = r.json.return.returnId;
    eq(r.json.return.status, "REQUESTED", "status");
    const again = await shop("POST", "/api/shop/returns", { token: c.idToken, body: { ...body, requestId: `${requestId}-c` } });
    eq(again.status, 409, "second request for the same item");
    const same = await shop("POST", "/api/shop/returns", { token: c.idToken, body });
    eq(same.status, 200, "same requestId is a retry, not a new request");
    return { returnId, duplicate: again.json.error };
  });

  await check(M, "5.3", "Admin Returns lists the request (listReturns) with order, type, reason and REQUESTED", async () => {
    await admins.support.refresh();
    const list = await admins.support.ok("listReturns");
    const r = list.find((x) => x.returnId === returnId || x.id === returnId);
    assert(r, "return in the admin list", list.map((x) => x.returnId || x.id));
    return { status: r.status, type: r.type, orderId: r.orderId, reason: r.reason };
  });

  await check(M, "5.4", "Admin approves and moves the return forward; the customer sees each state and a timeline; illegal jumps are refused", async () => {
    const bad = await admins.support.rpc("moveReturn", returnId, "RECEIVED", "skip", "x");
    assert(bad.status === 400, `illegal move refused, got ${bad.status}`, bad.json);
    for (const to of ["APPROVED", "PICKUP_SCHEDULED", "RECEIVED"]) {
      const r = await admins.support.rpc("moveReturn", returnId, to, `internal note for ${to}`, "x");
      eq(r.status, 200, `move to ${to} ${JSON.stringify(r.json)}`);
    }
    const mine = await shop("GET", `/api/shop/returns?orderId=${orderId}`, { token: c.idToken });
    const row = mine.json.returns.find((x) => x.returnId === returnId);
    eq(row.status, "RECEIVED", "customer status");
    assert(row.timeline.length >= 4, "timeline has the steps", row.timeline);
    assert(!JSON.stringify(mine.json).includes("internal note for"), "internal staff note is not shown to the customer");
    const tracking = await shop("GET", `/api/shop/orders/${orderId}`, { token: c.idToken });
    const tr = tracking.json?.tracking?.returns?.find((x) => x.returnId === returnId);
    eq(tr?.status, "RECEIVED", "order tracking also shows the return state");
    return { customer: row.status, timeline: row.timeline.map((t) => t.status) };
  });

  await check(M, "5.5", "Role limits: Finance cannot move a return; Auditor cannot either", async () => {
    const f = await admins.finance.rpc("moveReturn", returnId, "REFUNDED", "x", "x");
    const a = await admins.auditor.rpc("moveReturn", returnId, "REFUNDED", "x", "x");
    eq([f.status, a.status], [403, 403], "both refused");
    return { finance: f.json?.error, auditor: a.json?.error };
  });

  await check(M, "5.6", "Refund: shop ticket (REFUND_ISSUE, order linked) -> Support assigns and requests the refund -> order refund REQUESTED", async () => {
    const t = await shop("POST", "/api/shop/support", { token: c.idToken, body: { category: "REFUND_ISSUE", subject: "Refund for cracked bottle", description: "The bottle arrived cracked, please refund.", orderId } });
    eq(t.status, 200, `ticket ${JSON.stringify(t.json)}`);
    ctx.refundTicket = t.json.ticketId;
    await admins.support.ok("assignTicket", ctx.refundTicket, "E2E Support Exec", "Taking this", "x");
    const rr = await admins.support.rpc("requestRefundForTicket", ctx.refundTicket, "x");
    eq(rr.status, 200, `request refund ${JSON.stringify(rr.json)}`);
    await admins.super.refresh();
    const o = (await admins.super.ok("listOrders")).find((x) => x.id === orderId);
    eq(o.refund, "REQUESTED", "order refund state");
    eq(o.payment, "PAID", "payment is PAID (cash collected)");
    return { refund: o.refund, ticketAmount: rr.json.result.amount };
  });

  await check(M, "5.7", "Approve refund needs Finance and a recent password confirmation (step-up): without it STEP_UP_REQUIRED; Support is refused", async () => {
    const sup = await admins.support.rpc("approveRefund", ctx.refundTicket, "x");
    assert(sup.status === 403, `support refused, got ${sup.status}`, sup.json);
    const early = await admins.finance.rpc("approveRefund", ctx.refundTicket, "x");
    eq(early.json?.code, "STEP_UP_REQUIRED", `without step-up ${JSON.stringify(early.json)}`);
    await admins.finance.stepUp(STAFF_PASSWORD);
    const ok = await admins.finance.rpc("approveRefund", ctx.refundTicket, "x");
    eq(ok.status, 200, `approve ${JSON.stringify(ok.json)}`);
    return { resolution: ok.json.result.resolution };
  });

  await check(M, "5.8", "Customer sees the ticket resolution text after the refund approval", async () => {
    const mine = await shop("GET", "/api/shop/support", { token: c.idToken });
    const t = mine.json.tickets.find((x) => x.id === ctx.refundTicket);
    eq(t.status, "RESOLVED", "ticket status");
    assert(/Refund of/.test(t.resolution ?? ""), "resolution mentions the refund", t.resolution);
    return { status: t.status, resolution: t.resolution };
  });

  let ledgerBefore;
  await check(M, "5.9", "Finance marks the cash refund done (step-up, idempotency key): order refund COMPLETED, payment REFUNDED, a REFUND ledger entry is written", async () => {
    ledgerBefore = (await col("admin_ledger")).length;
    const key = `e2e-cash-${Date.now()}`;
    const r = await admins.finance.rpc("completeCashRefund", orderId, "Handed cash back at door", "x", key);
    eq(r.status, 200, `complete ${JSON.stringify(r.json)}`);
    eq(r.json.result.refund, "COMPLETED", "refund");
    eq(r.json.result.payment, "REFUNDED", "payment");
    const again = await admins.finance.rpc("completeCashRefund", orderId, "Handed cash back at door", "x", key);
    eq(again.status, 200, "idempotent retry returns the first result");
    const ledger = await col("admin_ledger");
    const refunds = ledger.filter((l) => l.type === "REFUND" && l.orderId === orderId);
    eq(refunds.length, 1, "exactly one ledger entry despite the retry");
    return { amount: refunds[0].amount, ledgerBefore, ledgerAfter: ledger.length };
  });

  await check(M, "5.10", "Finance numbers move: listLedger shows the refund; listSettlements and Overview read without error", async () => {
    const ledger = await admins.finance.ok("listLedger");
    assert(ledger.some((l) => l.type === "REFUND" && l.orderId === orderId), "refund in the ledger view");
    await admins.finance.ok("listSettlements");
    return { entries: ledger.length };
  });

  await check(M, "5.11", "Customer sees the refund on the order (payment status REFUNDED) in GET /api/shop/orders", async () => {
    const mine = await shop("GET", "/api/shop/orders", { token: c.idToken });
    const o = mine.json.orders.find((x) => x.orderId === orderId);
    assert(/REFUND/.test(o.payment.status), `the customer order still shows payment ${o.payment.status}: a cash refund is recorded only in the admin overlay`, o.payment);
    return o.payment;
  });

  await check(M, "5.12", "Return can be marked REFUNDED after a completed cash refund (COD return -> refunded)", async () => {
    const r = await admins.support.rpc("moveReturn", returnId, "REFUNDED", "cash refunded", "x");
    assert(r.status === 200, `moveReturn REFUNDED refused: ${r.json?.error}`, r.json);
    return r.json;
  });

  await check(M, "5.13", "Online refund path: signed shop route refuses an unsigned or stale request (401) and answers 503 RAZORPAY_NOT_CONFIGURED to a signed one", async () => {
    const url = `${SHOP_URL}/api/shop/internal/refund`;
    const body = JSON.stringify({ orderId: "GV-261202-ABCDEF", amount: 10, reason: "e2e", requestId: "e2e-refund-req-1" });
    const unsigned = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    eq(unsigned.status, 401, "unsigned");
    const stale = String(Date.now() - 10 * 60 * 1000);
    const sig = (ts) => createHmac("sha256", INTERNAL_API_SECRET).update(`${ts}.${body}`).digest("hex");
    const old = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-glowvai-timestamp": stale, "x-glowvai-signature": sig(stale) }, body });
    eq(old.status, 401, "stale");
    const ts = String(Date.now());
    const good = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-glowvai-timestamp": ts, "x-glowvai-signature": sig(ts) }, body });
    eq(good.status, 503, "signed but Razorpay keys absent");
    return { unsigned: 401, stale: 401, signed: (await good.json()).code };
  });

  await check(M, "5.14", "Online refund to Razorpay end to end (admin approve -> shop -> Razorpay refund -> PROCESSED)", async () => {
    skip("Not run: needs real Razorpay keys and the Razorpay API; none are available and no external payment service may be called from this harness.");
  });
}

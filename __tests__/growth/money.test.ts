import test from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "./memoryRepo";
import { balanceOf, checkoutMove, moneyEnabled, moneyPath, moneyView, paiseOf, parseMoneyToUse, planMoney, refundToMoneyTx, releaseMoneyTx, retakeMoneyTx } from "../../lib/shop/money";
import { isOnlinePaid } from "../../lib/rider/failedRules";
import { stuckOrder } from "../../lib/shop/opsAlertRules";

const UID = "u1";
const order = { orderId: "GV-1", uid: UID };
const balance = (repo: MemoryRepo) => balanceOf(repo.data(moneyPath(UID)));
const refund = (repo: MemoryRepo, paise: number, paymentId = "pay_1") =>
  repo.runTx(async (tx) => {
    const r = await refundToMoneyTx(tx, repo.ref, { ...order, paymentId, paise, now: 100 });
    r.commit();
    return r;
  });
const take = (repo: MemoryRepo, paise: number, orderId = "GV-2") =>
  repo.runTx(async (tx) => {
    const plan = await planMoney(tx, repo.ref, UID, checkoutMove(orderId, paise, 200));
    if (plan.ok) plan.commit();
    return plan;
  });

test("a refund is credited once for a payment, however often it is asked, and is a finished refund", async () => {
  const repo = new MemoryRepo();
  const first = await refund(repo, 15_450);
  await refund(repo, 15_450);
  await Promise.all([refund(repo, 15_450), refund(repo, 15_450)]);
  assert.equal(balance(repo), 15_450);
  const entry = (first.patch.refunds as Record<string, unknown>[])[0];
  assert.equal(entry.status, "PROCESSED");
  assert.equal(entry.amountPaise, 15_450);
  assert.equal(first.patch["payment.status"], "REFUNDED");
});

test("money never goes below zero, also when two orders use it at once", async () => {
  const repo = new MemoryRepo();
  await refund(repo, 10_000);
  const both = await Promise.all([take(repo, 8_000, "GV-2"), take(repo, 8_000, "GV-3")]);
  assert.equal(both.filter((p) => p.ok).length, 1);
  assert.equal(balance(repo), 2_000);
});

test("an order's money comes back once, can be taken again for a retry, and comes back again", async () => {
  const repo = new MemoryRepo();
  await refund(repo, 10_000);
  await take(repo, 6_050, "GV-1");
  let doc: Record<string, unknown> = { pricing: { moneyUsed: 60.5 } };
  const apply = async (fn: typeof releaseMoneyTx | typeof retakeMoneyTx) => {
    const r = await repo.runTx(async (tx) => {
      const plan = await fn(tx, repo.ref, doc, { ...order, now: 300 });
      plan.commit();
      return plan;
    });
    doc = { ...doc, ...r.patch };
    return "shortPaise" in r ? r.shortPaise : 0;
  };
  await apply(releaseMoneyTx);
  await apply(releaseMoneyTx);
  assert.equal(balance(repo), 10_000);
  await apply(retakeMoneyTx);
  await apply(retakeMoneyTx);
  assert.equal(balance(repo), 3_950);
  await apply(releaseMoneyTx);
  assert.equal(balance(repo), 10_000);
  await take(repo, 9_000, "GV-9");
  assert.equal(await apply(retakeMoneyTx), 6_050);
  assert.equal(balance(repo), 1_000);
});

test("an order without money touches no wallet", async () => {
  const repo = new MemoryRepo();
  await repo.runTx(async (tx) => (await releaseMoneyTx(tx, repo.ref, { pricing: {} }, { ...order, now: 1 })).commit());
  assert.equal(repo.docs.size, 0);
});

test("the amount asked for is checked", () => {
  assert.deepEqual(parseMoneyToUse(undefined), { ok: true, value: 0 });
  assert.deepEqual(parseMoneyToUse(19.99), { ok: true, value: 19.99 });
  for (const bad of [-1, 1.234, Number.NaN, Infinity, "50", 1e9, {}]) assert.equal(parseMoneyToUse(bad).ok, false);
  assert.equal(paiseOf(1.1), 110);
  assert.equal(paiseOf(-5), 0);
  assert.equal(moneyEnabled({}), true);
  assert.equal(moneyEnabled({ GLOWVAI_MONEY_ENABLED: "false" }), false);
});

test("a broken amount is refused before anything is written", async () => {
  const repo = new MemoryRepo();
  for (const paise of [0, -1, 1.5, Number.NaN, 99_999_999]) await assert.rejects(take(repo, paise));
  assert.equal(repo.docs.size, 0);
});

test("the customer sees the balance and what moved it, in rupees", async () => {
  const repo = new MemoryRepo();
  assert.deepEqual(await moneyView(repo, UID, {}), { enabled: true, balance: 0, history: [] });
  await refund(repo, 15_450);
  await take(repo, 5_000);
  const view = await moneyView(repo, UID, {});
  assert.equal(view.balance, 104.5);
  assert.deepEqual(view.history.map((h) => [h.signed, h.label, h.orderId]), [[-50, "Used on an order", "GV-2"], [154.5, "Refund", "GV-1"]]);
});

test("a cancelled order paid wholly with GlowVai Money asks nobody for a bank refund", () => {
  const paid = { status: "CANCELLED", updatedAt: 1, payment: { method: "ONLINE", status: "PAID" } };
  assert.equal(isOnlinePaid({ ...paid, pricing: { grandTotal: 0, moneyUsed: 154 } }), false);
  assert.equal(isOnlinePaid({ ...paid, pricing: { grandTotal: 154 } }), true);
  assert.equal(stuckOrder("GV-1", { ...paid, pricing: { grandTotal: 0, moneyUsed: 154 } }, null, 1e12), null);
  assert.equal(stuckOrder("GV-1", { ...paid, pricing: { grandTotal: 154 } }, null, 1e12)?.key, "GV-1__refund");
});

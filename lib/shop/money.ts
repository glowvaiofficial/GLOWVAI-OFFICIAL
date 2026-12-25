// GlowVai Money: rupees GlowVai holds for a customer, from the refund of a cancelled order they chose to keep in the app.
// It is not GlowVai Coins: it is the customer's own money, so it never expires and has no per-order cap, and it is kept
// in its own wallet and ledger (moneyWallets/{uid}/ledger). It cannot be bought or topped up.
//
// The same rules as the coin ledger (growth/ledger.ts): entries are only ever added, the balance is written in the same
// transaction as its entry, it never goes below zero, and one idempotency key is applied once.
// Amounts are whole paise in the database and rupees on an order (pricing.moneyUsed).
import { ledgerEntryId } from "./growth/ledger";
import type { GrowthRef, GrowthRepo, GrowthTx } from "./growth/repo";

type Row = Record<string, unknown>;
type RefOf = (path: string) => GrowthRef;

export type MoneySource = "REFUND" | "ORDER_PAYMENT" | "ORDER_RETURNED";

/** The most one entry can move: far above any order here, so a broken amount is refused. */
export const MAX_ENTRY_PAISE = 10_000_000;

export const moneyPath = (uid: string): string => `moneyWallets/${uid}`;
const entryPath = (uid: string, id: string): string => `${moneyPath(uid)}/ledger/${id}`;

/** On unless switched off (GLOWVAI_MONEY_ENABLED=false). Off stops new use only: money already on an order still comes back. */
export const moneyEnabled = (env: Record<string, string | undefined> = process.env): boolean => (env.GLOWVAI_MONEY_ENABLED ?? "").trim().toLowerCase() !== "false";

export const paiseOf = (rupees: unknown): number => {
  const n = Math.round(Number(rupees) * 100);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const rupeesOf = (paise: number): number => Math.round(paise) / 100;

/** What a customer asked to pay from their GlowVai Money: rupees with at most two decimals, 0 when left out. */
export function parseMoneyToUse(value: unknown): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, value: 0 };
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value * 100 > MAX_ENTRY_PAISE || Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return { ok: false, error: "The GlowVai Money amount is not valid." };
  }
  return { ok: true, value: rupeesOf(value * 100) };
}

export interface MoneyMove {
  type: "CREDIT" | "DEBIT";
  source: MoneySource;
  paise: number;
  key: string;
  reason: string;
  orderId: string;
  now: number;
}

export type MoneyPlan = { ok: true; duplicate: boolean; commit: () => void } | { ok: false; balancePaise: number };

/** Reads the wallet and this key's entry (call before any write in the transaction); `commit` writes the entry and balance. */
export async function planMoney(tx: GrowthTx, ref: RefOf, uid: string, move: MoneyMove): Promise<MoneyPlan> {
  if (!uid || !Number.isInteger(move.paise) || move.paise <= 0 || move.paise > MAX_ENTRY_PAISE) throw new Error("MONEY_AMOUNT_INVALID");
  const id = ledgerEntryId(move.key);
  const walletRef = ref(moneyPath(uid));
  const entryRef = ref(entryPath(uid, id));
  const wallet = await tx.get(walletRef);
  const existing = await tx.get(entryRef);
  if (existing.exists) return { ok: true, duplicate: true, commit: () => undefined };
  const before = balanceOf(wallet.exists ? wallet.data() : undefined);
  const after = move.type === "CREDIT" ? before + move.paise : before - move.paise;
  if (after < 0) return { ok: false, balancePaise: before };
  return {
    ok: true,
    duplicate: false,
    commit: () => {
      tx.create(entryRef, {
        id, uid, type: move.type, source: move.source, paise: move.paise, balanceAfterPaise: after,
        reason: move.reason.slice(0, 200), orderId: move.orderId, idempotencyKey: move.key, createdAt: move.now,
      });
      tx.set(walletRef, { uid, balancePaise: after, updatedAt: move.now }, { merge: true });
    },
  };
}

export function balanceOf(wallet: Row | undefined): number {
  const n = Math.floor(Number(wallet?.balancePaise ?? 0));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// ---- Money used on an order ----------------------------------------------------------------------------------------
// The same life as the coins on an order: taken at checkout, given back when the order ends without a delivery, and taken
// again when a failed payment is retried. moneyReleasedAt says which step is due; each step has its own key per cycle.

interface MoneyOrder {
  pricing?: { moneyUsed?: unknown } | null;
  moneyReleasedAt?: unknown;
  moneyReleaseCount?: unknown;
}
const cycleOf = (o: MoneyOrder): number => Math.max(0, Math.floor(Number(o.moneyReleaseCount ?? 0)) || 0);

export const checkoutMove = (orderId: string, paise: number, now: number): MoneyMove => ({
  type: "DEBIT", source: "ORDER_PAYMENT", paise, key: `money-checkout:${orderId}`, reason: `Used on order ${orderId}`, orderId, now,
});

/** Gives the order's money back to the wallet, once. Nothing due: commit does nothing and the patch is empty. */
export async function releaseMoneyTx(tx: GrowthTx, ref: RefOf, order: MoneyOrder, input: { uid: string; orderId: string; now: number }): Promise<{ commit: () => void; patch: Row }> {
  const paise = paiseOf(order.pricing?.moneyUsed);
  if (paise === 0 || order.moneyReleasedAt) return { commit: () => undefined, patch: {} };
  const cycle = cycleOf(order);
  const plan = await planMoney(tx, ref, input.uid, {
    type: "CREDIT", source: "ORDER_RETURNED", paise, key: `money-return:${input.orderId}:${cycle}`, reason: `Returned from order ${input.orderId}`, orderId: input.orderId, now: input.now,
  });
  if (!plan.ok) throw new Error("MONEY_RETURN_FAILED"); // a credit is never short
  return { commit: plan.commit, patch: { moneyReleasedAt: input.now, moneyReleaseCount: cycle + 1 } };
}

/** Takes the order's money again after a give-back. `shortPaise` is above 0, and nothing is taken, when it is no longer all there. */
export async function retakeMoneyTx(tx: GrowthTx, ref: RefOf, order: MoneyOrder, input: { uid: string; orderId: string; now: number }): Promise<{ commit: () => void; patch: Row; shortPaise: number }> {
  const paise = paiseOf(order.pricing?.moneyUsed);
  if (paise === 0 || !order.moneyReleasedAt) return { commit: () => undefined, patch: {}, shortPaise: 0 };
  const plan = await planMoney(tx, ref, input.uid, { ...checkoutMove(input.orderId, paise, input.now), key: `money-retake:${input.orderId}:${cycleOf(order)}` });
  if (!plan.ok) return { commit: () => undefined, patch: {}, shortPaise: paise };
  return { commit: plan.commit, patch: { moneyReleasedAt: null }, shortPaise: 0 };
}

// ---- A refund kept as GlowVai Money --------------------------------------------------------------------------------

/**
 * The refund of a paid online order into the customer's GlowVai Money, inside the transaction that cancels the order: the
 * credit, the refund entry and the payment status are saved together, so it is either wholly done or not at all. The refund
 * entry is a finished one, so refundablePaise is 0 afterwards and the same payment cannot also go back through Razorpay.
 */
export async function refundToMoneyTx(tx: GrowthTx, ref: RefOf, input: { uid: string; orderId: string; paymentId: string; paise: number; now: number }): Promise<{ commit: () => void; patch: Row; event: Row }> {
  const plan = await planMoney(tx, ref, input.uid, {
    type: "CREDIT", source: "REFUND", paise: input.paise, key: `money-refund:${input.paymentId}`, reason: `Refund for order ${input.orderId}`, orderId: input.orderId, now: input.now,
  });
  if (!plan.ok) throw new Error("MONEY_REFUND_FAILED");
  const amount = rupeesOf(input.paise);
  return {
    commit: plan.commit,
    patch: {
      refunds: [{
        requestId: `money:${input.paymentId}`.slice(0, 100), razorpayRefundId: null, amount, amountPaise: input.paise, status: "PROCESSED",
        reason: "The customer chose GlowVai Money", at: input.now, updatedAt: input.now, error: null, source: "money",
      }],
      "payment.status": "REFUNDED",
      refundedTo: "GLOWVAI_MONEY",
    },
    event: { at: input.now, actor: "GlowVai refunds", event: `Refund of ₹${amount} added to the customer's GlowVai Money` },
  };
}

// ---- What the customer sees ----------------------------------------------------------------------------------------

export interface MoneyView {
  enabled: boolean;
  balance: number; // rupees
  history: { id: string; signed: number; label: string; orderId: string | null; createdAt: number }[];
}

const LABEL: Record<string, string> = { REFUND: "Refund", ORDER_PAYMENT: "Used on an order", ORDER_RETURNED: "Returned from an order" };

/** The balance and the latest entries. A wallet that was never used is one read. */
export async function moneyView(repo: Pick<GrowthRepo, "ref" | "get" | "query">, uid: string, env?: Record<string, string | undefined>): Promise<MoneyView> {
  const wallet = await repo.get(repo.ref(moneyPath(uid)));
  const enabled = moneyEnabled(env);
  if (!wallet.exists) return { enabled, balance: 0, history: [] };
  const rows = await repo.query(`${moneyPath(uid)}/ledger`, [], { limit: 30, orderByDesc: "createdAt" });
  return {
    enabled,
    balance: rupeesOf(balanceOf(wallet.data())),
    history: rows.map((r) => {
      const d = r.data() ?? {};
      const amount = rupeesOf(Number(d.paise) || 0);
      return { id: r.id, signed: d.type === "CREDIT" ? amount : -amount, label: LABEL[String(d.source)] ?? "GlowVai Money", orderId: typeof d.orderId === "string" ? d.orderId : null, createdAt: Number(d.createdAt) || 0 };
    }),
  };
}

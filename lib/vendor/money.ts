// Money screens for one store: settlements, the ledger and the monthly statement. Pure functions, no server imports, so
// the tests run them directly. Nothing here writes anything and nothing is invented:
// - Sales: this store's DELIVERED orders, valued at item price x quantity (no delivery fee, no tax: GlowVai adds no tax to bills).
// - Returns: refunds the payment provider has accepted (PENDING or PROCESSED) on those orders, capped at the order's item value
//   (a refund may also cover delivery, which is not this store's money).
// - Payouts: admin_settlements marked RELEASED. The UTR and paid date come from the admin's PAYOUT ledger entry for that
//   settlement (reference = bank reference, at = date). Commission appears ONLY where a settlement stored it; orders store none.
// - Balance: sales less returns less what was settled (net paid plus the commission stored on that settlement).
import { itemsValue } from "./analytics";
import { istDay } from "./ledger";

type Doc = Record<string, unknown>;

export const MONEY_ORDER_LIMIT = 500;
export const MONEY_SETTLEMENT_LIMIT = 100;
export const MONEY_PAYOUT_LIMIT = 200;
export const SETTLEMENT_ORDERS_LIMIT = 100;
export const MAX_PAGE = 100;
export const DEFAULT_PAGE = 50;
export const MAX_RANGE_DAYS = 366;
export const MONEY_CACHE_MS = 2 * 60_000;
export const NO_TAX_NOTE = "GlowVai does not add tax to customer bills, so this statement has no GST or TCS lines.";

const IST_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const money = (n: number) => Math.round(n * 100) / 100;

function ms(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  if (typeof v === "string" && v.trim()) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  const f = (v as { toMillis?: () => unknown } | null)?.toMillis;
  if (typeof f === "function") {
    const t = f.call(v);
    return typeof t === "number" && Number.isFinite(t) ? t : null;
  }
  return null;
}

// ---- Input parsing ---------------------------------------------------------------------------------------------

/** limit: 1..MAX_PAGE, default DEFAULT_PAGE. null when it is not a whole number in range. */
export function parseLimit(v: string | null, max = MAX_PAGE, fallback = DEFAULT_PAGE): number | null {
  if (v === null || v === "") return fallback;
  if (!/^\d{1,4}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= max ? n : null;
}

/** Cursor is the number of rows already seen. */
export function parseCursor(v: string | null): number | null {
  if (v === null || v === "") return 0;
  if (!/^\d{1,6}$/.test(v)) return null;
  return Number(v);
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Start of an IST calendar day (YYYY-MM-DD) in epoch ms, or null when it is not a real date. */
export function istDayStart(day: string): number | null {
  const m = DAY_RE.exec(day);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return t - IST_MS;
}

/** A date range in IST days, from the first day's start to the end of the last day. Default: the last 30 days. */
export function parseRange(from: string | null, to: string | null, now: number): { from: number; to: number; fromDay: string; toDay: string } | null {
  const toDay = to ? to : istDay(now);
  const toStart = istDayStart(toDay);
  if (toStart === null) return null;
  const fromDay = from ? from : istDay(toStart - 29 * DAY_MS + IST_MS);
  const fromStart = istDayStart(fromDay);
  if (fromStart === null) return null;
  const end = toStart + DAY_MS - 1;
  if (fromStart > end) return null;
  if (end - fromStart >= MAX_RANGE_DAYS * DAY_MS) return null;
  return { from: fromStart, to: end, fromDay, toDay };
}

/** "YYYY-MM" to the IST month's first and last millisecond. null when invalid. */
export function parseMonth(v: string | null, now: number): { month: string; from: number; to: number } | null {
  const month = v === null || v === "" ? istDay(now).slice(0, 7) : v;
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (y < 2020 || y > 2100 || mo < 1 || mo > 12) return null;
  const from = Date.UTC(y, mo - 1, 1) - IST_MS;
  const to = Date.UTC(mo === 12 ? y + 1 : y, mo === 12 ? 0 : mo, 1) - IST_MS - 1;
  return { month, from, to };
}

// ---- Settlements -----------------------------------------------------------------------------------------------

export interface PayoutFact {
  settlementId: string;
  utr: string | null;
  paidAt: number | null;
}

/** Admin ledger rows of type PAYOUT become payout facts, keyed by settlement id ("Settlement SET-3" in the reason). */
export function payoutFacts(entries: Doc[]): Map<string, PayoutFact> {
  const out = new Map<string, PayoutFact>();
  for (const e of entries) {
    if (str(e.type).toUpperCase() !== "PAYOUT") continue;
    const m = /^Settlement\s+(\S+)$/.exec(str(e.reason).trim());
    if (!m) continue;
    const at = ms(e.at);
    const prev = out.get(m[1]);
    // If a settlement somehow has two payout rows, the latest one wins.
    if (prev && prev.paidAt !== null && at !== null && prev.paidAt >= at) continue;
    out.set(m[1], { settlementId: m[1], utr: str(e.reference).trim() || null, paidAt: at });
  }
  return out;
}

export type SettlementStatus = "PENDING" | "ON_HOLD" | "RELEASED";

export interface SettlementRow {
  id: string;
  period: string;
  status: SettlementStatus;
  gross: number;
  commission: number;
  netPayout: number;
  orderCount: number;
  /** The bank reference, only when the payout was completed. */
  utr: string | null;
  /** When the payout was completed (epoch ms), only when paid. */
  paidAt: number | null;
  createdAt: number | null;
}

export function toSettlementRow(d: Doc, fact: PayoutFact | undefined): SettlementRow | null {
  const id = str(d.id);
  const status = str(d.status).toUpperCase();
  const net = num(d.netPayout);
  if (!id || net === null) return null;
  if (status !== "PENDING" && status !== "ON_HOLD" && status !== "RELEASED") return null;
  const paid = status === "RELEASED";
  return {
    id,
    period: str(d.period),
    status,
    gross: money(num(d.gross) ?? 0),
    commission: money(num(d.commission) ?? 0),
    netPayout: money(net),
    orderCount: Array.isArray(d.orderIds) ? d.orderIds.filter((x) => typeof x === "string").length : 0,
    utr: paid ? fact?.utr ?? null : null,
    paidAt: paid ? fact?.paidAt ?? null : null,
    createdAt: ms(d.createdAt),
  };
}

const seqOf = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

/** Newest first. Only rows whose vendorId is this store's are read by the route; this also re-checks it. */
export function settlementRows(input: { settlements: Doc[]; payouts: Doc[]; vendorId: string }): SettlementRow[] {
  const facts = payoutFacts(input.payouts);
  const rows: SettlementRow[] = [];
  const seen = new Set<string>();
  for (const d of input.settlements) {
    if (str(d.vendorId) !== input.vendorId) continue;
    const row = toSettlementRow(d, facts.get(str(d.id)));
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
  }
  return rows.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) || seqOf(b.id) - seqOf(a.id));
}

export function page<T>(rows: T[], cursor: number, limit: number): { items: T[]; nextCursor: string | null; total: number } {
  const items = rows.slice(cursor, cursor + limit);
  return { items, nextCursor: cursor + limit < rows.length ? String(cursor + limit) : null, total: rows.length };
}

export interface SettlementOrderRow {
  orderId: string;
  deliveredAt: number | null;
  itemCount: number;
  itemsValue: number;
}

/** The orders inside one settlement: only orders that belong to this store (vendorUid), in the settlement's order. */
export function settlementOrders(orderIds: string[], orders: Doc[], uid: string): SettlementOrderRow[] {
  const byId = new Map<string, Doc>();
  for (const o of orders) if (str(o.vendorUid) === uid) byId.set(str(o.orderId) || str(o.id), o);
  const rows: SettlementOrderRow[] = [];
  for (const id of orderIds) {
    const o = byId.get(id);
    if (!o) continue;
    const items = Array.isArray(o.items) ? o.items : [];
    rows.push({
      orderId: id,
      deliveredAt: ms(o.deliveredAt),
      itemCount: items.reduce((s: number, it) => s + Math.max(0, Math.floor(num((it as Doc)?.quantity) ?? 0)), 0),
      itemsValue: money(itemsValue(o)),
    });
  }
  return rows;
}

// ---- Ledger ----------------------------------------------------------------------------------------------------

export type LedgerEntryType = "SALE" | "RETURN" | "PAYOUT";

export interface LedgerEntry {
  id: string;
  type: LedgerEntryType;
  at: number;
  /** Signed: sales add, returns and payouts take away. */
  amount: number;
  orderId: string | null;
  settlementId: string | null;
  /** Payouts only: the bank reference and the commission the settlement stored. */
  utr: string | null;
  commission: number | null;
  netPaid: number | null;
  /** Payout dated by the settlement's creation because the admin's payout record has no date. */
  dateApproximate: boolean;
  /** An amount the GlowVai team entered by hand: what it was for. Null on every other entry. */
  label?: string | null;
  /** Balance after this entry (all history, not only the window). */
  balance: number;
}

/** Refund amounts on a delivered order, capped (cumulatively) at the order's item value. */
export function orderRefunds(o: Doc): { at: number; amount: number; key: string }[] {
  const cap = itemsValue(o);
  const list = (Array.isArray(o.refunds) ? o.refunds : []) as Doc[];
  const rows = list
    .filter((r) => r && typeof r === "object" && (str(r.status) === "PENDING" || str(r.status) === "PROCESSED"))
    .map((r) => ({ at: ms(r.at) ?? ms(r.updatedAt) ?? 0, amount: num(r.amount) ?? 0, key: str(r.requestId) }))
    .filter((r) => r.amount > 0 && r.at > 0)
    .sort((a, b) => a.at - b.at);
  const out: { at: number; amount: number; key: string }[] = [];
  let left = cap;
  for (const r of rows) {
    const take = money(Math.min(r.amount, left));
    if (take <= 0) break;
    left = money(left - take);
    out.push({ ...r, amount: take });
  }
  return out;
}

/**
 * Amounts the GlowVai team typed in on Finance (vendorMoneyEntries): money paid to the store, or GlowVai's own share taken off.
 * A cancelled entry is ignored. They read as payouts, so an installed app that knows only three entry types shows them too.
 */
export function handEntries(rows: Doc[]): Omit<LedgerEntry, "balance">[] {
  return rows.flatMap((r) => {
    const amount = money(num(r.amount) ?? 0);
    const kind = str(r.kind);
    if (amount <= 0 || r.cancelledAt || (kind !== "PAID_TO_STORE" && kind !== "GLOWVAI_SHARE")) return [];
    const paid = kind === "PAID_TO_STORE";
    return [{ id: `hand:${str(r.id)}`, type: "PAYOUT" as const, at: ms(r.at) ?? 0, amount: -amount, orderId: null, settlementId: null, utr: str(r.reference) || null, commission: paid ? 0 : amount, netPaid: paid ? amount : 0, dateApproximate: false, label: paid ? "Paid to your store" : "GlowVai share" }];
  });
}

function allEntries(input: { orders: Doc[]; settlements: SettlementRow[]; hand?: Doc[] }, uid: string): Omit<LedgerEntry, "balance">[] {
  const out: Omit<LedgerEntry, "balance">[] = [];
  const seen = new Set<string>();
  for (const o of input.orders) {
    const orderId = str(o.orderId) || str(o.id);
    if (!orderId || seen.has(orderId)) continue;
    seen.add(orderId);
    if (str(o.vendorUid) !== uid || str(o.status).toUpperCase() !== "DELIVERED") continue;
    const at = ms(o.deliveredAt) ?? ms(o.updatedAt) ?? ms(o.createdAt) ?? 0;
    const gross = money(itemsValue(o));
    out.push({ id: `sale:${orderId}`, type: "SALE", at, amount: gross, orderId, settlementId: null, utr: null, commission: null, netPaid: null, dateApproximate: false });
    for (const r of orderRefunds(o)) {
      out.push({ id: `return:${orderId}:${r.key}`, type: "RETURN", at: r.at, amount: -r.amount, orderId, settlementId: null, utr: null, commission: null, netPaid: null, dateApproximate: false });
    }
  }
  for (const s of input.settlements) {
    if (s.status !== "RELEASED") continue;
    const at = s.paidAt ?? s.createdAt ?? 0;
    out.push({
      id: `payout:${s.id}`,
      type: "PAYOUT",
      at,
      amount: -money(s.netPayout + s.commission),
      orderId: null,
      settlementId: s.id,
      utr: s.utr,
      commission: s.commission,
      netPaid: s.netPayout,
      dateApproximate: s.paidAt === null,
    });
  }
  out.push(...handEntries(input.hand ?? []));
  const rank = { SALE: 0, RETURN: 1, PAYOUT: 2 } as const;
  return out.sort((a, b) => a.at - b.at || rank[a.type] - rank[b.type] || a.id.localeCompare(b.id));
}

export interface MoneyInput {
  uid: string;
  orders: Doc[];
  settlements: Doc[];
  payouts: Doc[];
  /** Amounts entered by hand on the admin Finance page. */
  hand?: Doc[];
}

export interface LedgerTotals {
  sales: number;
  returns: number;
  /** Net paid to the bank in the window. */
  paidOut: number;
  /** Commission stored on settlements paid in the window. */
  commission: number;
}

export interface LedgerResult {
  from: number;
  to: number;
  openingBalance: number;
  closingBalance: number;
  totals: LedgerTotals;
  entries: LedgerEntry[];
  nextCursor: string | null;
  total: number;
  truncated: boolean;
}

export function computeVendorLedger(
  input: MoneyInput & { vendorId: string; from: number; to: number; cursor: number; limit: number },
): LedgerResult {
  const settlements = settlementRows({ settlements: input.settlements, payouts: input.payouts, vendorId: input.vendorId });
  const raw = allEntries({ orders: input.orders, settlements, hand: input.hand }, input.uid);
  let balance = 0;
  let opening = 0;
  const inWindow: LedgerEntry[] = [];
  const totals: LedgerTotals = { sales: 0, returns: 0, paidOut: 0, commission: 0 };
  for (const e of raw) {
    if (e.at < input.from) {
      balance = money(balance + e.amount);
      opening = balance;
      continue;
    }
    balance = money(balance + e.amount);
    if (e.at > input.to) continue;
    inWindow.push({ ...e, balance });
    if (e.type === "SALE") totals.sales = money(totals.sales + e.amount);
    else if (e.type === "RETURN") totals.returns = money(totals.returns - e.amount);
    else {
      totals.paidOut = money(totals.paidOut + (e.netPaid ?? 0));
      totals.commission = money(totals.commission + (e.commission ?? 0));
    }
  }
  const closing = inWindow.length ? inWindow[inWindow.length - 1].balance : opening;
  const p = page(inWindow, input.cursor, input.limit);
  return {
    from: input.from,
    to: input.to,
    openingBalance: opening,
    closingBalance: closing,
    totals,
    entries: p.items,
    nextCursor: p.nextCursor,
    total: p.total,
    truncated: input.orders.length >= MONEY_ORDER_LIMIT || input.settlements.length >= MONEY_SETTLEMENT_LIMIT,
  };
}

// ---- Monthly statement -----------------------------------------------------------------------------------------

export interface StatementResult {
  month: string;
  from: number;
  to: number;
  ordersDelivered: number;
  grossSales: number;
  returns: number;
  returnCount: number;
  netSales: number;
  payoutsReceived: { count: number; netPaid: number; commission: number };
  taxNote: string;
  truncated: boolean;
}

export function computeStatement(input: MoneyInput & { vendorId: string; month: string; from: number; to: number }): StatementResult {
  const settlements = settlementRows({ settlements: input.settlements, payouts: input.payouts, vendorId: input.vendorId });
  const entries = allEntries({ orders: input.orders, settlements, hand: input.hand }, input.uid).filter((e) => e.at >= input.from && e.at <= input.to);
  let ordersDelivered = 0;
  let gross = 0;
  let returns = 0;
  let returnCount = 0;
  const pay = { count: 0, netPaid: 0, commission: 0 };
  for (const e of entries) {
    if (e.type === "SALE") {
      ordersDelivered += 1;
      gross = money(gross + e.amount);
    } else if (e.type === "RETURN") {
      returnCount += 1;
      returns = money(returns - e.amount);
    } else {
      pay.count += 1;
      pay.netPaid = money(pay.netPaid + (e.netPaid ?? 0));
      pay.commission = money(pay.commission + (e.commission ?? 0));
    }
  }
  return {
    month: input.month,
    from: input.from,
    to: input.to,
    ordersDelivered,
    grossSales: gross,
    returns,
    returnCount,
    netSales: money(gross - returns),
    payoutsReceived: pay,
    taxNote: NO_TAX_NOTE,
    truncated: input.orders.length >= MONEY_ORDER_LIMIT || input.settlements.length >= MONEY_SETTLEMENT_LIMIT,
  };
}

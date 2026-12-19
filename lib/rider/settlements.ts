// Rider payout history, pure functions (no Firestore) so the tests run them directly. Read only, nothing is invented:
// - PAID: one `riderSettlements/{partnerId}_{week}` document per week the team marked paid (deliveries, amount, reference, paidAt).
//   The payment reference is shown as `utr`; paidAt is epoch ms in the document and an ISO string here.
// - PENDING: this rider's `riderEarnings` documents not yet settled, grouped by their settlement week (Monday, IST).
// Money is rupees, the same unit as /api/rider/earnings (amounts are summed and rounded to 2 decimals, as the admin does).
// Never returned: the rider's id, who paid it (`paidBy`), bank details or any admin note.
type Doc = Record<string, unknown>;

export const SETTLEMENTS_CAP = 100;
export const SETTLEMENT_READ_LIMIT = 300;
export const EARNINGS_READ_LIMIT = 500;

export interface SettlementRow {
  id: string;
  periodLabel: string;
  deliveries: number;
  amount: number;
  status: "PENDING" | "PAID";
  paidAt: string | null;
  utr: string | null;
}

const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const money = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** "7 Dec - 13 Dec 2026" for the week that starts on the given Monday (YYYY-MM-DD). Anything else gives "Earlier week". */
export function periodLabel(week: string): string {
  if (!WEEK_RE.test(week)) return "Earlier week";
  const start = new Date(`${week}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return "Earlier week";
  const end = new Date(start.getTime() + 6 * 86_400_000);
  const part = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${part(start)} - ${part(end)} ${end.getUTCFullYear()}`;
}

/** A payment reference as the rider may see it: 3 to 60 plain characters, else null. */
export function cleanReference(v: unknown): string | null {
  const t = str(v).trim();
  return t.length >= 3 && t.length <= 60 && !/[<>]/.test(t) ? t : null;
}

function isoOf(v: unknown): string | null {
  const n = num(v);
  if (n <= 0) return null;
  const d = new Date(n);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function buildSettlements(input: { partnerId: string; settlements: { id: string; data: Doc }[]; earnings: Doc[]; readsCapped?: boolean }) {
  const rows: (SettlementRow & { week: string })[] = [];
  const paidWeeks = new Set<string>();
  for (const s of input.settlements) {
    // Only this rider's own records, even if a query ever returned more.
    if (str(s.data.partnerId) !== input.partnerId) continue;
    const week = str(s.data.week);
    paidWeeks.add(week);
    rows.push({
      id: s.id,
      week,
      periodLabel: periodLabel(week),
      deliveries: Math.max(0, Math.round(num(s.data.deliveries))),
      amount: money(num(s.data.amount)),
      status: "PAID",
      paidAt: isoOf(s.data.paidAt),
      utr: cleanReference(s.data.reference),
    });
  }
  const groups = new Map<string, { deliveries: number; amount: number }>();
  for (const e of input.earnings) {
    if (str(e.partnerId) !== input.partnerId || e.settled === true) continue;
    const week = str(e.week);
    const g = groups.get(week) ?? { deliveries: 0, amount: 0 };
    g.deliveries += 1;
    g.amount = money(g.amount + num(e.amount));
    groups.set(week, g);
  }
  for (const [week, g] of groups) {
    rows.push({ id: `pending-${WEEK_RE.test(week) ? week : "earlier"}`, week, periodLabel: periodLabel(week), deliveries: g.deliveries, amount: g.amount, status: "PENDING", paidAt: null, utr: null });
  }
  // Newest week first; in the same week the unpaid part comes first.
  rows.sort((a, b) => (a.week === b.week ? (a.status === b.status ? 0 : a.status === "PENDING" ? -1 : 1) : a.week < b.week ? 1 : -1));
  const totalPaid = money(rows.filter((r) => r.status === "PAID").reduce((t, r) => t + r.amount, 0));
  const totalPending = money(rows.filter((r) => r.status === "PENDING").reduce((t, r) => t + r.amount, 0));
  const capped = rows.slice(0, SETTLEMENTS_CAP).map(({ week: _w, ...r }) => r);
  return { settlements: capped, totalPaid, totalPending, truncated: rows.length > SETTLEMENTS_CAP || input.readsCapped === true };
}

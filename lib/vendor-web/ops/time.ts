// Time and money formatting for the operations screens (India: IST day boundaries, rupee amounts). Pure.

const IST_OFFSET_MS = 19_800_000;
const DAY_MS = 86_400_000;

/** Start of the IST calendar day that contains `now`, as epoch ms. */
export function istDayStart(now: number): number {
  return Math.floor((now + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

export function minutesAgo(ts: number, now: number): number {
  return Math.max(0, Math.floor((now - ts) / 60_000));
}

export function placedAgoLabel(ts: number, now: number): string {
  const m = minutesAgo(ts, now);
  return m < 1 ? "Placed just now" : `Placed ${m} min ago`;
}

export function formatRupees(amount: number): string {
  return formatMoney(amount);
}

/** Seconds as "45 s" or "2 min 5 s"; null when there is nothing to divide yet. */
export function formatSeconds(seconds: number | null): string {
  if (seconds === null) return "No data yet";
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return s ? `${m} min ${s} s` : `${m} min`;
}

const IST = "Asia/Kolkata";

/** Rupees with Indian digit grouping and tabular-friendly output. Whole rupees drop the ".00" (Rs 1,24,500). */
export function formatMoney(amount: number): string {
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
}

/** "4 Dec 2026" in India time. Empty for a missing or invalid time. */
export function formatDate(ts: number | null | undefined): string {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST }).format(ts);
}

/** "2:49 pm" in India time. */
export function formatClock(ts: number | null | undefined): string {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "";
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST }).format(ts).replace(/\s?([AP])M$/i, (_, c: string) => ` ${c.toLowerCase()}m`).replace(/\s+/g, " ");
}

/** "4 Dec 2026, 2:49 pm". */
export function formatDateTime(ts: number | null | undefined): string {
  const d = formatDate(ts);
  return d ? `${d}, ${formatClock(ts)}` : "";
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date after a week. */
export function relativeTime(ts: number, now: number): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 45) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return formatDate(ts);
}

/** "1 order", "3 orders". */
export function countLabel(n: number, one: string, many: string = `${one}s`): string {
  return `${new Intl.NumberFormat("en-IN").format(n)} ${n === 1 ? one : many}`;
}

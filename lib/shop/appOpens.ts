// Closed-test activity log: one small record per signed-in customer per day (India date), written when the app asks for
// the saved bag at start. Pure rules only; the store lives in appOpensStore.ts. Kept 30 days, then removed by a Firestore
// TTL policy on expireAt. Shows who opened the app and when. It never holds the full phone number or an email.
export const OPEN_RETENTION_DAYS = 30;
/** Opens closer together than this count as one open, so a busy phone does not write on every request. */
export const OPEN_REFRESH_MS = 5 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;

/** The calendar day in India for this moment, as YYYY-MM-DD. */
export function istDay(now: number): string {
  return new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function openDocId(uid: string, now: number): string {
  return `${istDay(now)}__${uid}`;
}

/** "••••1234": the last four digits only. */
export function maskPhone(phone: string | null | undefined): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : "";
}

export interface OpenRecord {
  firstOpenAt?: number;
  lastOpenAt?: number;
  opens?: number;
}

export interface OpenDecision {
  write: boolean;
  firstOpenAt: number;
  lastOpenAt: number;
  opens: number;
}

/** What to store for an open at `now`, given today's record (if any). `write` is false when it is too soon after the last one. */
export function nextOpen(existing: OpenRecord | undefined, now: number): OpenDecision {
  const last = Number(existing?.lastOpenAt) || 0;
  const first = Number(existing?.firstOpenAt) || 0;
  const opens = Number(existing?.opens) || 0;
  if (existing && last > 0 && now - last < OPEN_REFRESH_MS) return { write: false, firstOpenAt: first || last, lastOpenAt: last, opens };
  return { write: true, firstOpenAt: first || now, lastOpenAt: now, opens: opens + 1 };
}

export function expireAtFor(now: number): Date {
  return new Date(now + OPEN_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

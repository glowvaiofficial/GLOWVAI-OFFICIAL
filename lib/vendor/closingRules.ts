// A store switches itself off at its closing time (owner decision, 1 Jan 2027). Pure rules; ./closing.ts applies them.
// A store that switches itself on after closing meant it, so it stays on until its next closing time.
import { istClock } from "../shop/slots";
import { TIME_RE } from "./validation";

export interface StoreHours { openTime: string; closeTime: string }

/** An order placed just before closing may still be accepted for this long, so the store is not switched off under it. */
export const CLOSING_GRACE_MS = 60 * 60_000;
/** The store is reminded to switch on from this long before it opens, and no later than this after it opened. */
export const REMIND_BEFORE_MIN = 15;
export const REMIND_AFTER_MIN = 180;
export const CLOSING_REASON = "Closing time (switched off automatically)";

const DAY_MIN = 1440;
const minutesOf = (t: string): number | null => (TIME_RE.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);
const nowMinutes = (now: number): number => {
  const c = istClock(now);
  return c.hour * 60 + c.minute;
};

/** When the store last reached its closing time, or null while it is open by its hours or the hours cannot be read. */
export function closedSince(hours: StoreHours, now: number): number | null {
  const open = minutesOf(hours.openTime);
  const close = minutesOf(hours.closeTime);
  if (open === null || close === null || open === close) return null;
  const at = nowMinutes(now);
  // Hours may run past midnight (10:00 to 02:00).
  const inside = open < close ? at >= open && at < close : at >= open || at < close;
  if (inside) return null;
  return Math.floor(now / 60_000) * 60_000 - ((at - close + DAY_MIN) % DAY_MIN) * 60_000;
}

export type Closing = "NO" | "WAIT" | "CLOSE";

/** onlineAt is when the store last switched itself on; 0 when that was never recorded. */
export function closingOf(s: { isOnline: boolean; canOperate: boolean; hours: StoreHours; onlineAt: number; orderWaiting: boolean }, now: number): Closing {
  if (!s.isOnline || !s.canOperate) return "NO";
  const since = closedSince(s.hours, now);
  if (since === null || s.onlineAt >= since) return "NO";
  return s.orderWaiting && now - since < CLOSING_GRACE_MS ? "WAIT" : "CLOSE";
}

/** Whether to remind a store that was switched off at closing: NOW, LATER (not opening yet), or NEVER (too late for today). */
export function reminderOf(s: { isOnline: boolean; canOperate: boolean; hours: StoreHours; isOpenToday: boolean; autoClosedAt: number }, now: number): "NOW" | "LATER" | "NEVER" {
  const open = minutesOf(s.hours.openTime);
  if (s.isOnline || !s.canOperate || !s.isOpenToday || open === null) return "NEVER";
  const sinceOpen = (nowMinutes(now) - open + DAY_MIN) % DAY_MIN;
  if (sinceOpen >= DAY_MIN - REMIND_BEFORE_MIN || sinceOpen < REMIND_AFTER_MIN) return now - s.autoClosedAt < 5 * 60_000 ? "LATER" : "NOW";
  return now - s.autoClosedAt > DAY_MIN * 60_000 ? "NEVER" : "LATER";
}

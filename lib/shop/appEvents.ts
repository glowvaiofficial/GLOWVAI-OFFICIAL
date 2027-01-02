// What customers do in the app, counted per person and day for the admin's "Today in the app" and the funnel. Pure.
//
// appEventDays/{YYYY-MM-DD}/people/{key}: { app_open: 3, scan_done: 1, ..., day, updatedAt }. The key is a hash, so the record
// does not say who it is. The admin only counts these records, so a busy day never writes to one shared counter.
import { createHash } from "node:crypto";

export const APP_EVENTS = ["app_open", "scan_start", "scan_done", "add_to_cart", "order_placed", "bharosa_added"] as const;
export type AppEventName = (typeof APP_EVENTS)[number];
/** More of one event in one message than this is not a person tapping. */
const MAX_OF_ONE = 50;

export const APP_EVENT_DAYS = "appEventDays";
export const eventDay = (now: number): string => new Date(now + 19_800_000).toISOString().slice(0, 10);

/** Body: { counts: { app_open: 1, ... }, device }. Unknown names are left out; null when nothing usable is in it. */
export function parseAppEvents(body: unknown): { counts: Partial<Record<AppEventName, number>>; device: string | null } | null {
  const b = (body && typeof body === "object" ? body : {}) as { counts?: unknown; device?: unknown };
  const raw = (b.counts && typeof b.counts === "object" ? b.counts : {}) as Record<string, unknown>;
  const counts: Partial<Record<AppEventName, number>> = {};
  for (const name of APP_EVENTS) {
    const n = raw[name];
    if (typeof n === "number" && Number.isInteger(n) && n > 0) counts[name] = Math.min(n, MAX_OF_ONE);
  }
  if (Object.keys(counts).length === 0) return null;
  return { counts, device: typeof b.device === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(b.device) ? b.device : null };
}

/** One key per person: the account, or the phone while nobody is signed in. */
export const personKey = (uid: string | null, device: string | null): string | null =>
  uid || device ? createHash("sha256").update(`app-events|${uid ? `u:${uid}` : `d:${device}`}`).digest("hex").slice(0, 32) : null;

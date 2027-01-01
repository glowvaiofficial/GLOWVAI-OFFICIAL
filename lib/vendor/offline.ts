// Why a store is off and when it comes back (owner decision, 2 Jan 2027): a break with a time, or closed for today. Pure.
// Nothing here switches a store on: only the store does that.
import { istClock, istInstant } from "../shop/slots";
import { GIVE_UP_MS } from "../promise/rules";
import { rideHeldUntil } from "./offerWindow";

type Doc = Record<string, unknown>;
const MIN = 60_000;

export type OfflineKind = "BREAK" | "CLOSED_TODAY";
export interface Offline { kind: OfflineKind; backAt: number | null; at: number }

export const BREAK_MIN_MS = 5 * MIN;
export const BREAK_MAX_MS = 12 * 60 * MIN;

/** The store's choice from the request. An older app sends none: closed for today, so nothing is promised that it did not say. */
export function parseOffline(raw: unknown, now: number): { ok: true; value: Offline } | { ok: false; field: "offline" | "backAt"; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: { kind: "CLOSED_TODAY", backAt: null, at: now } };
  const o = (typeof raw === "object" ? raw : {}) as Doc;
  if (o.kind === "CLOSED_TODAY") return { ok: true, value: { kind: "CLOSED_TODAY", backAt: null, at: now } };
  if (o.kind !== "BREAK") return { ok: false, field: "offline", error: "Choose a break or closed for today." };
  const back = typeof o.backAt === "number" && Number.isFinite(o.backAt) ? Math.round(o.backAt) : 0;
  if (back < now + BREAK_MIN_MS || back > now + BREAK_MAX_MS) return { ok: false, field: "backAt", error: "Choose when you are back: 5 minutes to 12 hours from now." };
  return { ok: true, value: { kind: "BREAK", backAt: back, at: now } };
}

/** The stored choice; null while the store is on or never chose. */
export function offlineOf(app: Doc | null | undefined): Offline | null {
  const o = app?.offline as Doc | undefined;
  if (!app || app.isOnline === true || !o || (o.kind !== "BREAK" && o.kind !== "CLOSED_TODAY")) return null;
  return { kind: o.kind, backAt: typeof o.backAt === "number" ? o.backAt : null, at: typeof o.at === "number" ? o.at : 0 };
}

const dayOf = (t: number): string => {
  const c = istClock(t);
  return `${c.year}-${c.month}-${c.day}`;
};

/**
 * When a store that is off is expected back today, or null. A break says so itself. A store that closed on an earlier day opens
 * again at its own opening time; one that closed today stays closed today.
 */
export function expectedBackAt(app: Doc | null | undefined, hours: { openTime: string; isOpenToday: boolean }, now: number): number | null {
  if (!app || app.isOnline === true) return null;
  const off = offlineOf(app);
  if (off?.kind === "BREAK") return off.backAt;
  const since = off?.at || (typeof app.pausedAt === "number" ? app.pausedAt : 0);
  if (!since || dayOf(since) === dayOf(now) || !hours.isOpenToday || !/^\d{2}:\d{2}$/.test(hours.openTime)) return null;
  const opens = istInstant(now, 0, 0) + (Number(hours.openTime.slice(0, 2)) * 60 + Number(hours.openTime.slice(3))) * MIN;
  return now - opens < GIVE_UP_MS ? opens : null;
}

/** An order nobody came for in this long is stuck (staff are told elsewhere); it must not keep the store from closing for ever. */
export const PICKUP_STUCK_MS = 12 * 60 * MIN;

/** An accepted order that still waits at the store for its rider. A night order that rides in the morning does not keep a store open. */
export function waitsForPickup(order: Doc, now: number): boolean {
  const since = Math.max(Number(order.vendorAcceptedAt) || 0, Number(order.openingAt) || 0);
  if (now - since > PICKUP_STUCK_MS) return false;
  return ["VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"].includes(String(order.status ?? "")) && rideHeldUntil(order, now) === null;
}

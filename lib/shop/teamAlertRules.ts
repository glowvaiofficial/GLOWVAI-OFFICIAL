// The alerts of the admin spec (A22): what is true right now that the team must know once. Pure; the reads are in ./teamAlerts.ts.
// An alert holds an id, a store name or an amount. Never a customer's name, phone or address.
import { toMillis, type Doc } from "./orderState";
import type { Incident } from "./watch";

const HOUR = 3_600_000;
export const TICKET_WAITS_MS = HOUR;
export const BIG_REFUND = 2000;
/** A store that is off this long while the shop is open counts as closed: a short tap off and on does not. */
export const CLOSED_AFTER_MS = 15 * 60_000;

const obj = (v: unknown): Doc => (v && typeof v === "object" && !Array.isArray(v) ? (v as Doc) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const day = (now: number) => new Date(now + 19_800_000).toISOString().slice(0, 10);

/** An open ticket the team has not answered for an hour. */
export function waitingTicket(id: string, t: Doc, now: number): Incident | null {
  const since = toMillis(t.createdAt);
  if (str(t.status) === "RESOLVED" || (Array.isArray(t.messages) && t.messages.length > 0) || since === null || now - since <= TICKET_WAITS_MS) return null;
  return { kind: "TICKET_WAITING", side: "TEAM", orderId: "", partyId: id, partyName: "", id: `ticket__${id}`, detail: `Ticket ${id} has waited more than 1 hour for an answer.` };
}

/** An approved store that is off while the shop is open. A break counts only once it is over. */
export function closedStore(app: Doc, v: { uid: string; name: string; operating: boolean }, shopOpen: boolean, now: number): Incident | null {
  if (!v.operating || !shopOpen || app.isOnline === true) return null;
  const off = obj(app.offline);
  const back = Number(off.backAt) || 0;
  if (off.kind === "BREAK" && now <= back) return null;
  const since = Math.max(back, toMillis(off.at) ?? 0, toMillis(app.pausedAt) ?? 0);
  // A store that has not been on for a day is not news any more.
  if (now - since < CLOSED_AFTER_MS || now - since > 24 * HOUR) return null;
  return { kind: "VENDOR_CLOSED", side: "STORE", orderId: "", partyId: v.uid, partyName: v.name, id: `${day(now)}__closed__${v.uid}`, detail: "Switched off while the shop is open. Its items show as not available until it is on again." };
}

/** ₹2,000 or more waits to be given back. */
export const bigRefund = (key: string, orderId: string, amount: number): Incident | null =>
  amount >= BIG_REFUND ? { kind: "BIG_REFUND", side: "ORDER", orderId, partyId: key, partyName: "", id: `refund__${key}`, detail: `₹${Math.round(amount).toLocaleString("en-IN")} waits to be refunded.` } : null;

export const seatsFull = (taken: number, limit: number, now: number): Incident | null =>
  limit > 0 && taken >= limit ? { kind: "BHAROSA_FULL", side: "TEAM", orderId: "", partyId: "bharosa", partyName: "", id: `bharosa-full__${day(now).slice(0, 7)}`, detail: `All ${limit} seats are taken. New customers go to the waiting list.` } : null;

/** More uninstalls than usual: at least 5 in the day, and twice the average of the days before. Needs a week to compare with. */
export function manyUninstalls(days: { day: string; uninstalls: number }[]): Incident | null {
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day)).slice(-15);
  const last = sorted.pop();
  if (!last || sorted.length < 7) return null;
  const usual = sorted.reduce((s, d) => s + d.uninstalls, 0) / sorted.length;
  if (last.uninstalls < 5 || last.uninstalls < 2 * usual) return null;
  return { kind: "UNINSTALLS_HIGH", side: "APP", orderId: "", partyId: "play", partyName: "Customer app", id: `uninstalls__${last.day}`, detail: `${last.uninstalls} uninstalls on ${last.day}. Usual is about ${Math.round(usual)} a day.` };
}

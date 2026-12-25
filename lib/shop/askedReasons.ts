// The answers a rider or a store picks when the app asks "why?": going offline, passing on an offer, being late. One list per
// question, shared by the routes; the apps show the same codes. Pure, so the tests load it directly. Every answer is for the
// team only: events written with these carry `internal: true` and never reach the customer's tracking page.
import { cleanNote } from "../rider/rules";

export const RIDER_OFFLINE_REASONS = {
  SHIFT_OVER: "Shift is over",
  BREAK: "Taking a break",
  VEHICLE_PROBLEM: "Vehicle problem",
  PHONE_PROBLEM: "Phone or internet problem",
  PERSONAL: "Personal work",
  OTHER: "Other reason",
} as const;

export const RIDER_PASS_REASONS = {
  TOO_FAR: "Too far",
  VEHICLE_PROBLEM: "Vehicle problem",
  OFF_DUTY: "Off duty",
  OTHER: "Other reason",
} as const;

export const RIDER_LATE_REASONS = {
  TRAFFIC: "Heavy traffic",
  STORE_DELAY: "Store was not ready",
  ADDRESS_HARD: "Address was hard to find",
  CUSTOMER_WAIT: "Waited for the customer",
  VEHICLE_PROBLEM: "Vehicle problem",
  WEATHER: "Rain or bad weather",
  OTHER: "Other reason",
} as const;

export const STORE_LATE_REASONS = {
  MANY_ORDERS: "Many orders at once",
  ITEM_SEARCH: "Item was hard to find",
  STAFF_SHORT: "Not enough staff",
  POWER_INTERNET: "Power or internet problem",
  OTHER: "Other reason",
} as const;

export interface AskedReason {
  code: string;
  /** Short note; always there for OTHER, empty for the rest. */
  note: string;
  /** What the team reads: the label, or the note for OTHER. */
  text: string;
}

/** A picked answer, or null when the code is not on the list or OTHER has no note of 3 characters. */
export function readReason(list: Readonly<Record<string, string>>, code: unknown, note: unknown): AskedReason | null {
  if (typeof code !== "string" || !Object.prototype.hasOwnProperty.call(list, code)) return null;
  if (code !== "OTHER") return { code, note: "", text: list[code] };
  const said = cleanNote(note).slice(0, 120);
  return said.length < 3 ? null : { code, note: said, text: said };
}

/** Extra minutes over the planned trip before a delivery counts as late. */
export const TRIP_GRACE_MIN = 15;
/** The planned minutes when the store or the customer has no map position. */
export const TRIP_UNKNOWN_MIN = 20;

/** Whole minutes a trip ran over plan plus grace; 0 when it was in time or its start is not known. */
export function tripLateMinutes(startedAt: number, plannedMin: number | null, now: number): number {
  if (!(startedAt > 0) || now <= startedAt) return 0;
  const over = (now - startedAt) / 60_000 - (plannedMin ?? TRIP_UNKNOWN_MIN) - TRIP_GRACE_MIN;
  return over > 0 ? Math.ceil(over) : 0;
}

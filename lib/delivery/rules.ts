// The owner's delivery rules (admin_config/deliveryRules). Pure. A missing or wrong value takes the default, and every rule the
// owner has not chosen (pincodes, far orders, grouping, gifts) is off.
type Doc = Record<string, unknown>;

export interface DeliveryRules {
  packingMinutes: number;
  /** The quick promise: said only when the real time is this or less. */
  fastMinutes: number;
  /** Minute of the day (IST) after which the quick promise needs a store and a rider who chose to stay. Stored as "21:30". */
  lastFastMinute: number;
  /** One rider may carry more than one order (orders close together, from one store). */
  groupingEnabled: boolean;
  groupingKm: number;
  groupingMinutes: number;
  /** How long one rider has to accept. Null: not chosen here (the dispatch settings decide, else 2 minutes). */
  acceptSeconds: number | null;
  /** Ask the closest rider first and the next only after the accept time. */
  oneRiderAtATime: boolean;
  /** The delivery area. Empty: no refusal here. */
  pincodes: string[];
  /** An order is far when it is beyond this distance, or its time without any wait is beyond farMinutes. Null: not set. */
  farDistanceKm: number | null;
  farMinutes: number | null;
  /** The free gift on a customer's second order. */
  secondOrderGift: boolean;
  /** Both gifts on one order when both are due. */
  giftsStack: boolean;
}

export const ACCEPT_SECONDS_DEFAULT = 120;

const between = <T>(v: unknown, min: number, max: number, fallback: T): number | T => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

const minuteOfTime = (v: unknown, fallback: number): number => {
  const m = typeof v === "string" ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v.trim()) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

export function cleanDeliveryRules(raw: unknown): DeliveryRules {
  const x = (raw && typeof raw === "object" ? raw : {}) as Doc;
  return {
    packingMinutes: Math.round(between(x.packingMinutes, 0, 60, 5)),
    fastMinutes: Math.round(between(x.fastMinutes, 10, 120, 30)),
    lastFastMinute: minuteOfTime(x.lastFastTime, 21 * 60 + 30),
    groupingEnabled: x.groupingEnabled === true,
    groupingKm: between(x.groupingKm, 0.1, 10, 2),
    groupingMinutes: Math.round(between(x.groupingMinutes, 1, 60, 10)),
    acceptSeconds: between(x.acceptSeconds, 15, 300, null),
    oneRiderAtATime: x.oneRiderAtATime !== false,
    pincodes: Array.isArray(x.pincodes) ? [...new Set(x.pincodes.map(String).filter((p) => /^\d{6}$/.test(p)))].slice(0, 500) : [],
    farDistanceKm: between(x.farDistanceKm, 0.5, 100, null),
    farMinutes: between(x.farMinutes, 10, 240, null),
    secondOrderGift: x.secondOrderGift === true,
    giftsStack: x.giftsStack === true,
  };
}

/** Whether any gift can be given, so nothing is read for gifts while the owner has chosen none. */
export const giftsInUse = (r: DeliveryRules): boolean => r.secondOrderGift || r.farDistanceKm !== null || r.farMinutes !== null;

export const OUTSIDE_AREA_MESSAGE = "We deliver only in Vijayawada for now.";

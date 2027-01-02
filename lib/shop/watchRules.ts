// What counts as a problem with a store, a rider or an order that waits, and the words the team reads. Pure: the tests load it
// directly. Storing, closing and the owner's push are in ./watch.ts.
import { isUnassigned } from "../vendor/orders";

type Doc = Record<string, unknown>;
const MIN = 60_000;

/** Rings at one store with no answer before the team is told: the third one was missed too. */
export const MISSED_RINGS = 3;
/** The same for a store whose phone only gets the ordinary notification, sent every five minutes. */
export const MISSED_NOTICES = 2;
/** Rounds over all the riders with no answer before the team is told. */
export const MISSED_ROUNDS = 2;
/** "No" this many times in a day, from one store or one rider. */
export const DECLINES_A_DAY = 3;
export const DAY_MS = 24 * 60 * MIN;

export const WATCH_TITLES = {
  STORE_NO_ANSWER: "Store is not answering",
  STORE_UNREACHABLE: "Store phone cannot be reached",
  STORE_REFUSED_WITH_STOCK: "Store said no, but its stock shows the item",
  STORE_KEEPS_DECLINING: "Store keeps declining",
  NO_STORE_FREE: "No store can take this order now",
  CANCELLED_NO_STOCK: "Order cancelled: no store has the item",
  NO_RIDER: "No rider has accepted",
  RIDER_KEEPS_DECLINING: "Rider keeps declining",
  REFUND_BY_HAND: "Paid, but the item could not be added: refund it",
  LATE_ORDER: "Order is late",
  TICKET_WAITING: "Customer waits for an answer",
  VENDOR_CLOSED: "Vendor closed",
  BIG_REFUND: "Big refund",
  BHAROSA_FULL: "Bharosa seats are full",
  UNINSTALLS_HIGH: "More uninstalls than usual",
  APP_ERROR: "An app had an error",
} as const;
export type WatchKind = keyof typeof WATCH_TITLES;
/** Found by ./teamAlerts.ts, which also closes them when they are over. Told once: staff who close one do not get it again. */
export const TEAM_KINDS: ReadonlySet<unknown> = new Set<WatchKind>(["LATE_ORDER", "TICKET_WAITING", "VENDOR_CLOSED", "BIG_REFUND", "BHAROSA_FULL", "UNINSTALLS_HIGH"]);

const WAITS_FOR_STORE: WatchKind[] = ["STORE_NO_ANSWER", "STORE_UNREACHABLE", "NO_STORE_FREE"];

/** Whether an open alert still says something true. The ones about how a store or rider behaves stay a day, or until staff close them. */
export function stillTrue(kind: WatchKind, order: Doc | undefined, lastAt: number, now: number): boolean {
  if (WAITS_FOR_STORE.includes(kind)) return !!order && order.status === "PLACED" && isUnassigned(order);
  if (kind === "NO_RIDER") return !!order && (order.status === "PACKED" || order.status === "READY_FOR_PICKUP") && !order.deliveryPartnerId;
  if (TEAM_KINDS.has(kind) && kind !== "UNINSTALLS_HIGH") return true;
  return now - lastAt < DAY_MS;
}

export const ago = (ms: number): string => {
  const min = Math.max(1, Math.round(ms / MIN));
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

const REASON: Record<string, string> = {
  OUT_OF_STOCK: "out of stock",
  ITEM_DAMAGED: "item damaged",
  STORE_BUSY: "store busy",
  CLOSING_SOON: "closing soon",
  OTHER: "other reason",
};
export const reasonText = (reason: string): string => REASON[reason] ?? reason.toLowerCase().replace(/_/g, " ");

export const noAnswerText = (a: { times: number; since: number; seenAt: number | null; now: number }): string =>
  `Told ${a.times} times in ${ago(a.now - a.since)} and nobody accepted or declined. ` +
  (a.seenAt ? `Its app was last open ${ago(a.now - a.seenAt)} ago.` : "Its app has not been opened yet.") +
  " It is still being asked. Call the store.";

const BLOCKS: Record<string, string> = {
  OFFLINE: "switched off",
  DECLINED: "said no",
  NO_STOCK: "without the item in stock",
  NOT_OPERATING: "not approved or paused",
  AREA: "outside its service area",
  TARGETED: "waiting for the store staff chose",
};
export function noStoreText(why: Record<string, number>): string {
  const parts = Object.entries(why).map(([k, n]) => `${n} ${BLOCKS[k] ?? "not available"}`);
  return parts.length ? `Stores for this pincode: ${parts.join(", ")}. The order waits and they are asked again.` : "No store serves this pincode. The order waits.";
}

const RIDER_BLOCKS: Record<string, string> = {
  STALE: "app not used for hours",
  PINCODE: "in other areas",
  BUSY: "already carrying the most orders allowed",
  CASH_LIMIT: "holding too much cash",
  DECLINED: "said no",
  NOT_APPROVED: "not approved",
};
export function noRiderText(a: { asked: number; declined: number; rounds: number; since: number; now: number; why: Record<string, number> }): string {
  if (a.asked === 0) {
    const parts = Object.entries(a.why).map(([k, n]) => `${n} ${RIDER_BLOCKS[k] ?? "not available"}`);
    return parts.length ? `No rider could be asked. On duty: ${parts.join(", ")}.` : "No rider is on duty.";
  }
  const no = a.declined > 0 ? `${a.declined} said no, ${Math.max(0, a.asked - a.declined)} did not answer` : "nobody answered";
  return `Asked ${a.asked} ${a.asked === 1 ? "rider" : "riders"}, ${a.rounds} ${a.rounds === 1 ? "round" : "rounds"} in ${ago(a.now - a.since)}: ${no}. They are still being asked.`;
}

/** The times of the last day with this one added. */
export function addDecline(times: unknown, now: number): number[] {
  return [...(Array.isArray(times) ? times : []).filter((t): t is number => typeof t === "number" && now - t < DAY_MS), now].slice(-20);
}

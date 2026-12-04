// One map from an order's state to how it looks on every order screen: label, chip colours, header tint, icon.
// Cool colours only (the portal has no warm hues). Pure: the screens ask these functions, nothing else decides a colour.
import type { OpsOrder } from "./types";

export type OrderStateKey = "OFFER" | "PREPARING" | "PACKED" | "READY" | "RIDER_ASSIGNED" | "OUT" | "DELIVERED" | "CANCELLED" | "DECLINED" | "EXPIRED";
export type StateIcon = "bell" | "package" | "package-check" | "bike" | "truck" | "check-circle" | "x-circle" | "clock";

export interface OrderStateStyle {
  label: string;
  /** Chip background and text. */
  chipBg: string;
  chipText: string;
  /** Header band behind the order title. */
  tint: string;
  /** Accent for dots, rings and bars of this state. */
  accent: string;
  icon: StateIcon;
}

export const ORDER_STATE_STYLE: Record<OrderStateKey, OrderStateStyle> = {
  OFFER: { label: "New offer", chipBg: "#EEF4FF", chipText: "#0B3B8F", tint: "#EEF4FF", accent: "#0057FB", icon: "bell" },
  PREPARING: { label: "Preparing", chipBg: "#E8ECFF", chipText: "#3730A3", tint: "#EEF0FF", accent: "#4F46E5", icon: "package" },
  PACKED: { label: "Packed", chipBg: "#E0F5F4", chipText: "#0F5F5C", tint: "#E8F7F6", accent: "#0F8B87", icon: "package-check" },
  READY: { label: "Ready for pickup", chipBg: "#E0F5F4", chipText: "#0F5F5C", tint: "#E8F7F6", accent: "#0F8B87", icon: "package-check" },
  RIDER_ASSIGNED: { label: "Rider assigned", chipBg: "#DCEBFF", chipText: "#0B3B8F", tint: "#EAF2FF", accent: "#0057FB", icon: "bike" },
  OUT: { label: "Out for delivery", chipBg: "#0057FB", chipText: "#FFFFFF", tint: "#DCEBFF", accent: "#0057FB", icon: "truck" },
  DELIVERED: { label: "Delivered", chipBg: "#E7F7EE", chipText: "#136C3A", tint: "#EAF8F0", accent: "#16794D", icon: "check-circle" },
  CANCELLED: { label: "Cancelled", chipBg: "#FDE8E6", chipText: "#9B2418", tint: "#FEF0EE", accent: "#C33A48", icon: "x-circle" },
  DECLINED: { label: "Declined by you", chipBg: "#EEF1F6", chipText: "#475569", tint: "#F1F5F9", accent: "#64748B", icon: "x-circle" },
  EXPIRED: { label: "Expired", chipBg: "#EEF1F6", chipText: "#475569", tint: "#F1F5F9", accent: "#64748B", icon: "clock" },
};

type StateInput = Pick<OpsOrder, "status" | "isOffer" | "cancelled"> & { dispatch?: OpsOrder["dispatch"] };

const RIDER_STATES = new Set(["RIDER_ASSIGNED", "RIDER_AT_STORE"]);

export function orderStateOf(order: StateInput): OrderStateKey {
  if (order.cancelled || order.status === "CANCELLED" || order.status === "RETURNED_TO_STORE") return "CANCELLED";
  if (order.isOffer) return "OFFER";
  const rider = order.dispatch ? RIDER_STATES.has(order.dispatch.state) : false;
  switch (order.status) {
    case "VENDOR_ACCEPTED":
      return "PREPARING";
    case "PACKED":
      return rider ? "RIDER_ASSIGNED" : "PACKED";
    case "READY_FOR_PICKUP":
      return rider ? "RIDER_ASSIGNED" : "READY";
    case "OUT_FOR_DELIVERY":
      return "OUT";
    case "DELIVERED":
      return "DELIVERED";
    default:
      return "EXPIRED";
  }
}

export const stateStyleOf = (order: StateInput): OrderStateStyle => ORDER_STATE_STYLE[orderStateOf(order)];

// ---- Offer countdown -------------------------------------------------------------------------------------------

export const OFFER_WINDOW_MS = 10 * 60_000;
/** The countdown turns red in the last 30 seconds. */
export const OFFER_URGENT_MS = 30_000;

export interface Countdown {
  text: string;
  tone: "blue" | "red";
  overdue: boolean;
  /** Share of the window still left, 0 to 1 (0 when overdue). */
  fraction: number;
}

const mmss = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")}`;

export function offerCountdown(expiresAt: number, now: number): Countdown {
  const left = expiresAt - now;
  if (left <= 0) return { text: mmss(-left), tone: "red", overdue: true, fraction: 0 };
  return { text: mmss(left), tone: left <= OFFER_URGENT_MS ? "red" : "blue", overdue: false, fraction: Math.min(1, left / OFFER_WINDOW_MS) };
}

/** Offers: the one that runs out first comes first. */
export const byExpiry = (a: OpsOrder, b: OpsOrder) => (a.offerExpiresAt ?? a.placedAt) - (b.offerExpiresAt ?? b.placedAt);

// ---- Pack-by timer ---------------------------------------------------------------------------------------------

export interface PackTimer {
  text: string;
  tone: "green" | "blue" | "red";
  overdue: boolean;
}

/** Green with more than 5 minutes left, blue from 5 to 2 minutes, red below 2 minutes and once overdue. */
export function packTimer(packBy: number | null | undefined, now: number): PackTimer | null {
  if (!packBy) return null;
  const left = packBy - now;
  if (left <= 0) return { text: `${mmss(-left)} overdue`, tone: "red", overdue: true };
  return { text: `${mmss(left)} left`, tone: left > 5 * 60_000 ? "green" : left >= 2 * 60_000 ? "blue" : "red", overdue: false };
}

export const TIMER_COLOURS = {
  green: { bg: "#E7F7EE", text: "#136C3A" },
  blue: { bg: "#E6EEFF", text: "#0B3B8F" },
  red: { bg: "#FDE8E6", text: "#9B2418" },
} as const;

// ---- Five-step progress ----------------------------------------------------------------------------------------

export const FLOW_STEPS = ["Accepted", "Packed", "Ready", "Picked up", "Delivered"] as const;

export interface FlowStep {
  label: (typeof FLOW_STEPS)[number];
  at: number | null;
  done: boolean;
  current: boolean;
}

export function flowSteps(order: OpsOrder): FlowStep[] {
  const t = order.stageTimes;
  const times = [t?.acceptedAt ?? order.acceptedAt ?? null, t?.packedAt ?? order.packedAt ?? null, t?.readyAt ?? order.readyAt ?? null, t?.pickedUpAt ?? null, t?.deliveredAt ?? null];
  const byStatus: Record<string, number> = { VENDOR_ACCEPTED: 1, PACKED: 2, READY_FOR_PICKUP: 3, OUT_FOR_DELIVERY: 4, DELIVERED: 5 };
  const reached = order.isOffer ? 0 : (byStatus[order.status] ?? 0);
  return FLOW_STEPS.map((label, i) => ({ label, at: times[i], done: i < reached, current: i === reached && !order.cancelled }));
}

// ---- Dispatch card ---------------------------------------------------------------------------------------------

export function dispatchText(order: OpsOrder): { title: string; body: string } {
  const rider = order.rider ?? null;
  switch (order.dispatch?.state) {
    case "FINDING_RIDER":
      return { title: "Finding a rider...", body: "GlowVai is offering this order to nearby riders. Keep the parcel ready." };
    case "RIDER_ASSIGNED":
      return { title: `Rider assigned: ${[rider?.firstName, rider?.vehicle].filter(Boolean).join(" · ") || "on the way"}`, body: "The rider is heading to your store. Match the pickup code at handover." };
    case "RIDER_AT_STORE":
      return { title: "Rider is at the store", body: "Check the order number and the pickup code, then hand over the parcel." };
    case "PICKED_UP":
      return { title: "Picked up", body: rider ? `${rider.firstName} has the parcel and is on the way to the customer.` : "The parcel is on the way to the customer." };
    case "EXHAUSTED":
      return { title: "No rider yet", body: "No rider has taken this order so far. GlowVai is looking again; keep the parcel ready." };
    default:
      return { title: "Rider search starts when you mark it ready", body: "Mark the order ready for pickup so GlowVai can find a rider." };
  }
}

export const paymentLabel = (order: Pick<OpsOrder, "paymentMethod">) => (order.paymentMethod === "ONLINE" ? "Prepaid" : "COD");

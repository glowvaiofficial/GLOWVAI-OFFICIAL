// The order-flow part of the vendor order view: payment type, customer area, distance, stage times, rider, dispatch
// state, pack deadline and earnings. Pure functions. Privacy: only the customer's first name (after accept), area and
// pincode, the rider's first name and vehicle label. Never a phone, full address, email, coordinates or free text.
type Doc = Record<string, unknown>;

/** The store has this many minutes after accepting to mark an order packed. The only place this number is written. */
export const PACK_MINUTES = 10;

export type PaymentMethod = "COD" | "ONLINE";
export type DispatchState = "NOT_STARTED" | "FINDING_RIDER" | "RIDER_ASSIGNED" | "RIDER_AT_STORE" | "PICKED_UP" | "EXHAUSTED";

export interface StageTimes {
  placedAt: number | null;
  acceptedAt: number | null;
  packedAt: number | null;
  readyAt: number | null;
  riderAssignedAt: number | null;
  pickedUpAt: number | null;
  deliveredAt: number | null;
  cancelledAt: number | null;
}

export interface OrderFlowView {
  paymentMethod: PaymentMethod;
  customer: { firstName: string | null; area: string; pincode: string };
  distanceKm: number | null;
  /** Named stageTimes (not timeline): timeline is the older array of labelled steps and stays as it was. */
  stageTimes: StageTimes;
  rider: { firstName: string; vehicle: string | null } | null;
  dispatch: { state: DispatchState };
  sla: { packBy: number | null; packMinutes: number };
  earnings: { orderValue: number; commissionPct: number | null; net: number | null };
}

export interface FlowContext {
  /** The store's own pin (vendor application coordinates). */
  store?: { lat: number; lng: number } | null;
  commissionPct?: number | null;
  /** Vehicle label of the assigned rider, read from the rider's profile by the route. */
  riderVehicle?: string | null;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ms = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export const paymentMethodOf = (order: Doc): PaymentMethod => (["ONLINE", "UPI_QR"].includes(str(((order.payment ?? {}) as Doc).method).toUpperCase()) ? "ONLINE" : "COD");

function point(raw: unknown): { lat: number; lng: number } | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Doc;
  const c = ((d.coordinates ?? d.coords ?? d) as Doc) ?? {};
  const lat = Number(c.latitude ?? c.lat);
  const lng = Number(c.longitude ?? c.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0) ? { lat, lng } : null;
}

/** The store's pin from its application (or the admin overlay), or null. */
export const storePointOf = (app: Doc | null | undefined, overlay: Doc | null | undefined) => point({ coordinates: overlay?.coordinates ?? app?.coordinates });

/** Straight-line km between two points, 1 decimal. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

export function stageTimesOf(order: Doc, cancelled: boolean): StageTimes {
  const rider = (((order.dispatch ?? {}) as Doc).rider ?? {}) as Doc;
  const hasRider = Boolean(str(order.deliveryPartnerId) || str(rider.acceptedBy));
  let cancelledAt: number | null = null;
  if (cancelled) {
    cancelledAt = ms(order.cancelledAt);
    if (!cancelledAt && Array.isArray(order.events)) {
      // Only the time of the last "cancel" event is read, never its text.
      for (const e of order.events) {
        const ev = (e ?? {}) as Doc;
        const at = ms(ev.at);
        if (at && /cancel/i.test(str(ev.event))) cancelledAt = Math.max(cancelledAt ?? 0, at);
      }
    }
    cancelledAt = cancelledAt ?? ms(order.updatedAt);
  }
  return {
    placedAt: ms(order.createdAt),
    acceptedAt: ms(order.vendorAcceptedAt),
    packedAt: ms(order.vendorPackedAt),
    readyAt: ms(order.vendorReadyAt),
    riderAssignedAt: hasRider ? (ms(order.assignedAt) ?? ms(rider.acceptedAt) ?? ms(order.riderAcceptedAt)) : null,
    pickedUpAt: ms(order.pickedUpAt) ?? ms(order.outForDeliveryAt),
    deliveredAt: ms(order.deliveredAt),
    cancelledAt,
  };
}

export function dispatchStateOf(order: Doc, status: string, cancelled: boolean): DispatchState {
  if (cancelled) return "NOT_STARTED";
  if (status === "OUT_FOR_DELIVERY" || status === "DELIVERED") return "PICKED_UP";
  if (status !== "READY_FOR_PICKUP" && status !== "PACKED") return "NOT_STARTED";
  const rider = (((order.dispatch ?? {}) as Doc).rider ?? {}) as Doc;
  if (str(order.deliveryPartnerId) || str(rider.acceptedBy)) return order.riderAtStoreAt ? "RIDER_AT_STORE" : "RIDER_ASSIGNED";
  if (status === "PACKED") return "NOT_STARTED";
  return rider.exhausted === true ? "EXHAUSTED" : "FINDING_RIDER";
}

const firstWord = (s: string) => s.trim().split(/\s+/)[0] ?? "";

export function riderOf(order: Doc, vehicle: string | null | undefined): { firstName: string; vehicle: string | null } | null {
  const rider = (((order.dispatch ?? {}) as Doc).rider ?? {}) as Doc;
  if (!str(order.deliveryPartnerId) && !str(rider.acceptedBy)) return null;
  const first = firstWord(str(order.deliveryPartnerName));
  const firstName = !first || first.length > 40 || /[\d@]/.test(first) ? "Your rider" : first;
  const v = (vehicle ?? "").trim();
  return { firstName, vehicle: v && v.length <= 40 ? v : null };
}

export function orderFlow(order: Doc, o: { status: string; cancelled: boolean; itemsValue: number; firstName?: string; context?: FlowContext }): OrderFlowView {
  const address = (order.shippingAddress ?? {}) as Doc;
  const ctx = o.context ?? {};
  const dest = point(order.customerLocation);
  const times = stageTimesOf(order, o.cancelled);
  const pct = typeof ctx.commissionPct === "number" && ctx.commissionPct >= 0 && ctx.commissionPct <= 100 ? ctx.commissionPct : null;
  return {
    paymentMethod: paymentMethodOf(order),
    customer: { firstName: o.firstName ?? null, area: str(address.area).trim() || str(address.city).trim(), pincode: str(address.pincode).trim() },
    distanceKm: ctx.store && dest ? distanceKm(ctx.store, dest) : null,
    stageTimes: times,
    rider: riderOf(order, ctx.riderVehicle),
    dispatch: { state: dispatchStateOf(order, o.status, o.cancelled) },
    sla: { packBy: times.acceptedAt ? times.acceptedAt + PACK_MINUTES * 60_000 : null, packMinutes: PACK_MINUTES },
    earnings: { orderValue: o.itemsValue, commissionPct: pct, net: pct === null ? null : Math.round(o.itemsValue * (1 - pct / 100) * 100) / 100 },
  };
}

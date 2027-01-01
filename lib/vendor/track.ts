// What a store sees of the rider who carries its order: first name, photo, where the rider is, minutes and the steps with their
// real times. Pure. Never a phone number, the customer's address or pin; near the customer's door the rider's position is
// left out, because it would be the address.
import { stageTimesOf } from "./orderFlow";

type Doc = Record<string, unknown>;
type Pt = { lat: number; lng: number };
export type TrackStage = "WAITING" | "TO_STORE" | "AT_STORE" | "TO_CUSTOMER" | "AT_CUSTOMER" | "DELIVERED" | "ENDED";

/** Closer to the customer than this, the store no longer gets the rider's position. */
export const DOOR_KM = 0.5;

export function trackStage(order: Doc, cancelled: boolean): TrackStage {
  const status = String(order.status ?? "");
  if (cancelled || status === "CANCELLED" || status === "DELIVERY_FAILED" || status === "RETURNED_TO_STORE") return "ENDED";
  if (status === "DELIVERED") return "DELIVERED";
  if (status === "OUT_FOR_DELIVERY") return order.riderArrivedAt ? "AT_CUSTOMER" : "TO_CUSTOMER";
  if (!order.deliveryPartnerId) return "WAITING";
  return order.riderAtStoreAt ? "AT_STORE" : "TO_STORE";
}

/** Rounded to about 110 m. */
export const roughly = (p: Pt): Pt => ({ lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 });

/** The rider's position for the store, or null near the customer and when the customer's place is not known. */
export function pointForStore(stage: TrackStage, rider: Pt | null, kmToCustomer: number | null): Pt | null {
  if (!rider) return null;
  if (stage === "TO_STORE" || stage === "AT_STORE") return roughly(rider);
  return stage === "TO_CUSTOMER" && kmToCustomer !== null && kmToCustomer > DOOR_KM ? roughly(rider) : null;
}

export function trackTimes(order: Doc, cancelled: boolean) {
  const { acceptedAt, readyAt, riderAssignedAt, pickedUpAt, deliveredAt } = stageTimesOf(order, cancelled);
  return { acceptedAt, readyAt, riderAssignedAt, pickedUpAt, deliveredAt };
}

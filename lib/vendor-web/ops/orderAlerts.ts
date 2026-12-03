import { tabOf } from "./merge";
import type { OpsOrder } from "./types";

/** One line in the Notifications list, built from the store's real orders (nothing is invented). */
export interface OrderAlert {
  id: string;
  orderId: string;
  at: number;
  title: string;
  tone: "action" | "neutral" | "success" | "danger";
}

/** Same events as the vendor app: new offer, accepted, packed, collected or delivered, cancelled. Newest first. */
export function orderAlerts(orders: OpsOrder[]): OrderAlert[] {
  const out: OrderAlert[] = [];
  for (const o of orders) {
    const tab = tabOf(o);
    if (tab === "offers") {
      out.push({ id: `${o.orderId}:offer`, orderId: o.orderId, at: o.placedAt, title: `New order offer ${o.reference}`, tone: "action" });
      continue;
    }
    if (o.acceptedAt) out.push({ id: `${o.orderId}:accepted`, orderId: o.orderId, at: o.acceptedAt, title: `You accepted ${o.reference}`, tone: "neutral" });
    if (o.packedAt) out.push({ id: `${o.orderId}:packed`, orderId: o.orderId, at: o.packedAt, title: `${o.reference} packed`, tone: "neutral" });
    if (o.readyAt) out.push({ id: `${o.orderId}:ready`, orderId: o.orderId, at: o.readyAt, title: `${o.reference} ready for pickup`, tone: "neutral" });
    if (tab === "completed" && o.updatedAt) {
      out.push({
        id: `${o.orderId}:${o.status}`,
        orderId: o.orderId,
        at: o.updatedAt,
        title: o.status === "DELIVERED" ? `${o.reference} delivered` : `${o.reference} is with the delivery partner`,
        tone: "success",
      });
    }
    if (tab === "cancelled") {
      out.push({ id: `${o.orderId}:cancelled`, orderId: o.orderId, at: o.updatedAt || o.placedAt, title: `${o.reference} was cancelled`, tone: "danger" });
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 40);
}

// Staff end a delivery the rider cannot end in the app (phone dead, no code, rider gone). Called by the signed internal route
// /api/shop/internal/delivery-result. The order ends up exactly as when the rider does it: the rider is paid, an open
// exception is closed, the customer and the store are told, and a failure waits for the GlowVai team like any other.
import "server-only";
import { db } from "@/lib/shop/server";
import { FieldValue } from "firebase-admin/firestore";
import { notifyOrderEventById } from "@/lib/shop/orderEvents";
import { isStaffCancelled } from "@/lib/vendor/orders";
import { recordPartnerEvent } from "./dispatch/statsStore";
import { afterDelivered, endLiveTrip, readEarning, recordCash, writeEarning } from "./deliveries";
import { RiderError } from "./errors";
import { failureEventText } from "./failedRules";
import { ORDER_ID_RE } from "./assignments";
import { cashPending, cashTotal, cleanNote, DELIVERED, DELIVERY_FAILED, OUT, splitOf, type Doc } from "./rules";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Why staff cannot record this result now, or null. Pure. */
export function staffResultRefusal(order: Doc | null, staffCancelled: boolean): RiderError | null {
  if (!order) return new RiderError("NOT_FOUND", 404, "That order could not be found.");
  if (staffCancelled || order.status === "CANCELLED") return new RiderError("ORDER_CANCELLED", 409, "This order is cancelled.");
  if (order.status === DELIVERED) return new RiderError("INVALID_STATE", 409, "This order is already delivered.");
  if (order.status === DELIVERY_FAILED) return new RiderError("INVALID_STATE", 409, "This delivery is already marked failed. Choose re-attempt, return or cancel under Failed deliveries.");
  if (order.status !== OUT) return new RiderError("INVALID_STATE", 409, "This order is not out for delivery.");
  return null;
}

export interface StaffResultInput { orderId: unknown; outcome: unknown; note: unknown; cashTaken?: unknown; actor: string }

export async function recordStaffResult(input: StaffResultInput, now = Date.now()) {
  const orderId = typeof input.orderId === "string" && ORDER_ID_RE.test(input.orderId) ? input.orderId : "";
  if (!orderId) throw new RiderError("NOT_FOUND", 404, "That order could not be found.");
  const { outcome } = input;
  if (outcome !== "DELIVERED" && outcome !== "FAILED") throw new RiderError("INVALID_INPUT", 400, "Choose delivered or failed.");
  const note = cleanNote(input.note);
  if (note.length < 3) throw new RiderError("REASON_REQUIRED", 400, "Write the proof or the reason (at least 3 characters).");
  const staff = input.actor.slice(0, 80);
  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const ovRef = store.collection("admin_orders").doc(orderId);
  const read = (snaps: { exists: boolean; data: () => Doc | undefined }[]) => {
    const order = snaps[0].exists ? (snaps[0].data() as Doc) : null;
    const overlay = snaps[1].exists ? (snaps[1].data() as Doc) : null;
    const refusal = staffResultRefusal(order, isStaffCancelled(overlay));
    if (refusal) throw refusal;
    return { order: order as Doc, overlay };
  };

  // Cash the rider took but could not record. It is written like the rider's own record, so the rider owes it to GlowVai.
  if (outcome === "DELIVERED" && input.cashTaken === true) {
    const { order } = read(await store.getAll(ref, ovRef));
    const riderId = str(order.deliveryPartnerId);
    if (cashPending(order) && riderId) {
      await recordCash({ id: riderId, name: str(order.deliveryPartnerName) }, orderId, splitOf(order)?.qrRupees ?? cashTotal(order), now, staff);
    }
  }

  const partnerId = await store.runTransaction(async (tx) => {
    const { order, overlay } = read(await tx.getAll(ref, ovRef));
    const riderId = str(order.deliveryPartnerId);
    const open = (order.deliveryException ?? null) as Doc | null;
    const events = Array.isArray(order.events) ? order.events : [];
    if (outcome === "DELIVERED") {
      if (cashPending(order)) throw new RiderError("PAYMENT_PENDING", 409, "The customer's payment is not recorded yet. If the rider took the cash, tick the cash box. If not, mark the delivery failed.");
      const earned = riderId ? await readEarning(tx, order) : null;
      tx.update(ref, {
        status: DELIVERED,
        deliveredAt: now,
        updatedAt: now,
        deliveredBy: "staff",
        ...(open ? { deliveryException: { ...open, status: "RESOLVED", resolution: "DELIVERED", resolvedAt: now, resolvedBy: staff, resolutionReason: note } } : {}),
        events: [...events, { at: now, actor: "GlowVai", event: "Delivered, confirmed by the GlowVai team", status: DELIVERED }],
      });
      tx.delete(store.collection("riderDeliveryCodes").doc(orderId));
      if (earned) writeEarning(tx, orderId, riderId, earned, now);
    } else {
      tx.update(ref, {
        status: DELIVERY_FAILED,
        deliveryFailedAt: now,
        deliveryAttempts: (Number(order.deliveryAttempts) || 0) + 1,
        riderArrivedAt: null,
        updatedAt: now,
        deliveryException: { status: "OPEN", kind: "FAILED_DELIVERY", reason: "OTHER", note, raisedAt: now, raisedByPartnerId: riderId, raisedByName: str(order.deliveryPartnerName), raisedByStaff: staff },
        events: [...events, { at: now, actor: "GlowVai", event: failureEventText("OTHER"), status: DELIVERY_FAILED }],
      });
    }
    // A step staff had marked by hand would keep showing on top of the order's new state.
    if (overlay?.fulfilment) tx.update(ovRef, { fulfilment: FieldValue.delete(), delivery: FieldValue.delete() });
    tx.set(store.collection("riderAudit").doc(), { at: now, actor: "staff", staff, orderId, partnerId: riderId, action: `STAFF_${outcome}`, from: OUT, to: outcome === "DELIVERED" ? DELIVERED : DELIVERY_FAILED, reason: note });
    return riderId;
  });

  if (outcome === "DELIVERED") await afterDelivered(orderId, partnerId, "GlowVai staff");
  else {
    if (partnerId) {
      await store.collection("riderLocations").doc(partnerId).delete().catch(() => undefined);
      await recordPartnerEvent([partnerId], "failed");
    }
    await endLiveTrip(orderId);
    await notifyOrderEventById(orderId, "delivery_failed");
  }
  return { orderId, status: outcome === "DELIVERED" ? DELIVERED : DELIVERY_FAILED };
}

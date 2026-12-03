// The pickup code: a 4-digit code the STORE reads out to the delivery partner at handover. The order keeps only a salted
// hash (orders.pickupCode); the plain code is sealed in riderPickupCodes/{orderId} (same vault as the delivery code) so
// the store can see it again. The partner types it to take the parcel; five wrong codes lock it for 30 minutes.
import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/lib/shop/server";
import { RiderError } from "./errors";
import { hashSecret } from "./pin";
import { openCode, sealCode } from "./codeVault";
import { ASSIGNABLE_STATUSES, isCancelled, type Doc } from "./rules";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The store's view: the pickup code for one of ITS OWN orders that is ready for pickup. Created on first read.
 * Used by the vendor portal (GET /api/handover/pickup-code/[orderId]).
 */
export async function pickupCodeForStore(vendorUid: string, orderId: string, now = Date.now()): Promise<{ code: string; partnerAssigned: boolean }> {
  const orders = db().collection("orders");
  const vault = db().collection("riderPickupCodes").doc(orderId);
  return db().runTransaction(async (tx) => {
    const [snap, overlay, sealed] = await tx.getAll(orders.doc(orderId), db().collection("admin_orders").doc(orderId), vault);
    const order = snap.exists ? (snap.data() as Doc) : null;
    if (!order || !vendorUid || str(order.vendorUid) !== vendorUid) throw new RiderError("NOT_FOUND", 404, "We could not find that order.");
    if (isCancelled(order, overlay.exists ? (overlay.data() as Doc) : null)) throw new RiderError("ORDER_CANCELLED", 409, "This order was cancelled.");
    if (!(ASSIGNABLE_STATUSES as readonly string[]).includes(str(order.status))) throw new RiderError("INVALID_STATE", 409, "The pickup code is shown while the order is ready for pickup.");
    const partnerAssigned = Boolean(str(order.deliveryPartnerId));
    const existing = sealed.exists ? await openCode(sealed.data(), orderId) : null;
    if (existing && (order.pickupCode as Doc | undefined)?.hash) return { code: existing, partnerAssigned };
    const code = String(randomInt(0, 10000)).padStart(4, "0");
    tx.set(vault, { ...(await sealCode(code, orderId)), createdAt: now });
    tx.update(snap.ref, { pickupCode: { hash: await hashSecret(code), createdAt: now, wrong: 0, lockedUntil: 0 } });
    return { code, partnerAssigned };
  });
}

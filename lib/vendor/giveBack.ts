// An accepted order goes back to the offer pool: the store gave it back itself, or staff took it from a store that does not
// answer. The store's reserved stock goes back, the store is excluded for now, and a rider who had the pickup is let go.
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { heldUntil } from "./offerWindow";
import { declinedBy } from "./orders";
import { PRODUCT_ID_RE } from "./validation";

type Doc = Record<string, unknown>;

export interface GiveBack {
  orderId: string;
  order: Doc;
  /** The store that holds the order now. */
  uid: string;
  reason: string;
  note?: string;
  now: number;
  /** Who did it and what happened, as written in the order's history. */
  actor: string;
  event: string;
  by: "vendor" | "staff";
}

/** Reads the store's stock lines, then writes everything. Call it after the caller's own reads. Answers the rider who was let go, or "". */
export async function giveBackTx(tx: Transaction, store: Firestore, g: GiveBack): Promise<string> {
  const { orderId, order, uid, now } = g;
  const ref = store.collection("orders").doc(orderId);
  const reservation = (order.stockReservation ?? {}) as Doc;
  const items = reservation.vendorUid === uid && Array.isArray(reservation.items) ? (reservation.items as Doc[]) : [];
  const inventory = store.collection("vendors").doc(uid).collection("vendorInventory");
  const lines = items
    .map((it) => {
      const productId = String(it.productId ?? "");
      const variantId = typeof it.variantId === "string" && it.variantId ? it.variantId : null;
      return { key: variantId ? `${productId}::${variantId}` : productId, productId, quantity: Math.floor(Number(it.quantity) || 0) };
    })
    .filter((l) => PRODUCT_ID_RE.test(l.productId) && l.quantity > 0);
  const snaps = lines.length ? await tx.getAll(...lines.map((l) => inventory.doc(l.key))) : [];

  snaps.forEach((s, i) => {
    if (s.exists) tx.update(s.ref, { stock: (Number((s.data() as Doc).stock) || 0) + lines[i].quantity, updatedAt: now });
  });
  const dispatch = (order.dispatch ?? {}) as Doc;
  const riderId = typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : "";
  const entry: Doc = { vendorUid: uid, reason: g.reason, at: now, stage: String(order.status) };
  if (g.note) entry.note = g.note;
  const wasReady = order.status === "READY_FOR_PICKUP";
  tx.update(ref, {
    status: "PLACED",
    // The other stores get the full time to accept from now (lib/vendor/offerWindow.ts).
    // One still held for the morning stays held.
    offerStartedAt: heldUntil(order, now) ?? now,
    vendorId: null,
    vendorUid: null,
    vendorName: null,
    vendorStatus: "PENDING",
    vendorAcceptedAt: null,
    vendorPackedAt: null,
    // A parcel that was ready had a pickup code. It dies here: the next store gets its own.
    ...(wasReady ? { vendorReadyAt: null, "pickup.codeHash": null, "pickup.vendorUid": null } : {}),
    // The rider was going to this store. Another store may be far from them, so riders are asked again once it has packed.
    deliveryPartnerId: null,
    deliveryPartnerName: null,
    assignedAt: null,
    riderAcceptedAt: null,
    riderAtStoreAt: null,
    "dispatch.rider": null,
    "stockReservation.vendorUid": null,
    "stockReservation.items": [],
    // Staff may have sent the order to this store alone: that ends here, or no other store could take it.
    "dispatch.targetVendorUid": null,
    "dispatch.targetUntil": null,
    "dispatch.declinedBy": [...new Set([...declinedBy(order), uid])],
    "dispatch.declines": [...(Array.isArray(dispatch.declines) ? dispatch.declines : []), entry],
    updatedAt: now,
    events: [...(Array.isArray(order.events) ? order.events : []), { at: now, actor: g.actor, event: g.event }],
  });
  if (wasReady) tx.delete(store.collection("vendors").doc(uid).collection("pickupCodes").doc(orderId));
  if (riderId) {
    tx.set(store.collection("riderAudit").doc(), {
      at: now, action: g.by === "staff" ? "STAFF_TOOK_BACK" : "STORE_GAVE_BACK", orderId, partnerId: riderId, from: String(order.status), to: "PLACED", actor: g.by,
    });
  }
  return riderId;
}

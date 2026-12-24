import { forgetRings } from "@/app/api/shop/internal/ring-offer/ringOffer";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { notifyRiderCancelled } from "@/lib/shop/roleNotify";
import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { notifyOfferPool } from "@/lib/vendor/notify";
import { heldUntil } from "@/lib/vendor/offerWindow";
import { declinedBy, isMine, isStaffCancelled, isStockReason, orderPincode } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { ORDER_ID_RE, PRODUCT_ID_RE, parseDecline } from "@/lib/vendor/validation";
import { cancelIfNobodyHasIt } from "@/lib/shop/noStock";
import { noteStoreDecline } from "@/lib/shop/watch";

export const dynamic = "force-dynamic";
// The other stores are rung after the answer, for as long as the new offer lasts (lib/vendor/notify.ts keepRinging).
export const maxDuration = 300;

type Doc = Record<string, unknown>;

// The store backs out of an order it accepted (before the parcel is ready): the store's reserved stock goes back, the order
// returns to the offer pool for other stores, this store is excluded, and a rider who had taken the pickup is let go. The customer's order is
// cancelled only when the store has no stock and no other store near them has it (lib/shop/noStock.ts).
export const POST = vendorRoute<{ orderId: string }>({ route: "cancel", ip: perMinute(20), user: perMinute(10) }, async ({ req, me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const parsed = parseDecline(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });

  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved || vendor.suspended) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const ovRef = store.collection("admin_orders").doc(orderId);
  const given = await store.runTransaction(async (tx) => {
    const [snap, ovSnap] = await tx.getAll(ref, ovRef);
    const order = snap.exists ? (snap.data() as Doc) : null;
    if (!order || !isMine(order, me.uid)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
    if (order.status === "CANCELLED" || isStaffCancelled(ovSnap.exists ? (ovSnap.data() as Doc) : null)) throw new VendorError("ORDER_CANCELLED", 409);
    if (order.status !== "VENDOR_ACCEPTED" && order.status !== "PACKED") {
      throw new VendorError("INVALID_STATE", 409, "Only an accepted or packed order can be given back. Ask support once it is ready for pickup.");
    }
    const reservation = (order.stockReservation ?? {}) as Doc;
    const items = reservation.vendorUid === me.uid && Array.isArray(reservation.items) ? (reservation.items as Doc[]) : [];
    const inventory = store.collection("vendors").doc(me.uid).collection("vendorInventory");
    const lines = items
      .map((it) => {
        const productId = String(it.productId ?? "");
        const variantId = typeof it.variantId === "string" && it.variantId ? it.variantId : null;
        return { key: variantId ? `${productId}::${variantId}` : productId, productId, quantity: Math.floor(Number(it.quantity) || 0) };
      })
      .filter((l) => PRODUCT_ID_RE.test(l.productId) && l.quantity > 0);
    const snaps = lines.length ? await tx.getAll(...lines.map((l) => inventory.doc(l.key))) : [];

    const now = Date.now();
    snaps.forEach((s, i) => {
      if (s.exists) tx.update(s.ref, { stock: (Number((s.data() as Doc).stock) || 0) + lines[i].quantity, updatedAt: now });
    });
    const dispatch = (order.dispatch ?? {}) as Doc;
    const riderId = typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : "";
    const entry: Doc = { vendorUid: me.uid, reason: parsed.value.reason, at: now, stage: String(order.status) };
    if (parsed.value.note) entry.note = parsed.value.note;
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
      "dispatch.declinedBy": [...new Set([...declinedBy(order), me.uid])],
      "dispatch.declines": [...(Array.isArray(dispatch.declines) ? dispatch.declines : []), entry],
      updatedAt: now,
      events: [
        ...(Array.isArray(order.events) ? order.events : []),
        { at: now, actor: `Vendor ${vendor.storeName}`, event: `Store gave the order back (${parsed.value.reason}); offered to other stores` },
      ],
    });
    if (riderId) tx.set(store.collection("riderAudit").doc(), { at: now, action: "STORE_GAVE_BACK", orderId, partnerId: riderId, from: String(order.status), to: "PLACED", actor: "vendor" });
    return { pincode: orderPincode(order), riderId, order };
  });
  // This store is in dispatch.declinedBy now, so it is not rung.
  deferAfterResponse(async () => {
    await forgetRings(store, orderId);
    if (given.riderId) await notifyRiderCancelled(given.riderId, orderId);
    await noteStoreDecline(store, { uid: me.uid, storeName: vendor.storeName, orderId, order: given.order, reason: parsed.value.reason });
    if (isStockReason(parsed.value.reason) && (await cancelIfNobodyHasIt(store, orderId))) return;
    await notifyOfferPool(store, orderId, given.pincode);
  });
  return { orderId };
});

export const OPTIONS = preflight;

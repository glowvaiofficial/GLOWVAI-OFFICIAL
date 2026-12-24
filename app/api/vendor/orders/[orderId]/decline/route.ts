import { activeTarget, forgetRings } from "@/app/api/shop/internal/ring-offer/ringOffer";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { notifyOfferPool } from "@/lib/vendor/notify";
import { heldUntil } from "@/lib/vendor/offerWindow";
import { declinedBy, declineHolds, isMine, isStockReason, offerBlock, orderPincode } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { ORDER_ID_RE, parseDecline } from "@/lib/vendor/validation";
import { cancelIfNobodyHasIt } from "@/lib/shop/noStock";
import { noteStoreDecline } from "@/lib/shop/watch";

export const dynamic = "force-dynamic";
// When staff had sent the order to this store alone, the other stores are rung after the answer (lib/vendor/notify.ts keepRinging).
export const maxDuration = 300;

type Doc = Record<string, unknown>;

// Declines an offer. The order stays offered to the other stores. This store is asked again only after a rest, if nobody has
// taken it by then, and never when it does not have the item (lib/vendor/orders.ts declineHolds). When no other store has the
// item either, the customer's order is cancelled and refunded (lib/shop/noStock.ts).
export const POST = vendorRoute<{ orderId: string }>({ route: "decline", ip: perMinute(30), user: perMinute(20) }, async ({ req, me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const parsed = parseDecline(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });

  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.canOperate) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const ref = store.collection("orders").doc(orderId);
  // openTo: the pincode to offer the order to next, only when this store was the one staff had sent it to.
  const said = await store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const order = snap.exists ? (snap.data() as Doc) : null;
    if (!order) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
    if (declineHolds(order, me.uid, Date.now())) return null; // Already declined: nothing to do.
    if (order.status === "CANCELLED") throw new VendorError("ORDER_CANCELLED", 409);
    if (isMine(order, me.uid)) throw new VendorError("INVALID_STATE", 409, "You already accepted this order.");
    const now = Date.now();
    const block = offerBlock(order, vendor, now);
    if (block === "ASSIGNED") throw new VendorError("ORDER_ALREADY_ASSIGNED", 409);
    // Offline stores may still decline an offer they were shown.
    if (block && block !== "OFFLINE") throw new VendorError("NOT_ELIGIBLE", 403);

    const dispatch = (order.dispatch ?? {}) as Doc;
    const entry: Doc = { vendorUid: me.uid, reason: parsed.value.reason, at: now };
    if (parsed.value.note) entry.note = parsed.value.note;
    const wasTarget = activeTarget(order, now) === me.uid;
    tx.update(ref, {
      "dispatch.declinedBy": [...new Set([...declinedBy(order), me.uid])],
      "dispatch.declines": [...(Array.isArray(dispatch.declines) ? dispatch.declines : []), entry],
      // Held for this store alone until now: the others may take it, with the full time to accept. Any other decline leaves
      // the clock alone, and an order still held for the morning stays held.
      ...(wasTarget ? { "dispatch.targetVendorUid": null, "dispatch.targetUntil": null, offerStartedAt: heldUntil(order, now) ?? now } : {}),
      updatedAt: now,
      events: [
        ...(Array.isArray(order.events) ? order.events : []),
        { at: now, actor: `Vendor ${vendor.storeName}`, event: `Order declined by the store (${parsed.value.reason})` },
      ],
    });
    return { order, openTo: wasTarget ? orderPincode(order) : null };
  });
  if (said) {
    deferAfterResponse(async () => {
      await noteStoreDecline(store, { uid: me.uid, storeName: vendor.storeName, orderId, order: said.order, reason: parsed.value.reason });
      if (isStockReason(parsed.value.reason) && (await cancelIfNobodyHasIt(store, orderId))) return;
      if (said.openTo === null) return;
      // This store is in dispatch.declinedBy now, so it is not rung.
      await forgetRings(store, orderId);
      await notifyOfferPool(store, orderId, said.openTo);
    });
  }
  return { orderId };
});

export const OPTIONS = preflight;

import { notifyRiderOfOrder } from "@/lib/shop/roleNotify";
import { notifyOrderEventDeferred } from "@/lib/shop/orderEvents";
import { db } from "@/lib/shop/server";
import { runAfter } from "@/lib/shop/timing";
import { dispatchReadyOrder } from "@/lib/rider/dispatch/service";
import { VendorError } from "@/lib/vendor/errors";
import { decideReady } from "@/lib/vendor/fulfilment";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { isMine, isStaffCancelled, toVendorOrder } from "@/lib/vendor/orders";
import { pickupCodeFields, newPickupCode } from "@/lib/vendor/pickup";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { flowContextFor } from "@/lib/vendor/orderContext";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

// Marks my packed order ready for pickup. This only says the parcel is waiting at the store: no rider is assigned here.
export const POST = vendorRoute<{ orderId: string }>({ route: "ready", ip: perMinute(30), user: perMinute(20) }, async ({ me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");

  // A paused store still finishes the orders it accepted.
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const ovRef = store.collection("admin_orders").doc(orderId);
  const result = await store.runTransaction(async (tx) => {
    const [snap, ovSnap] = await tx.getAll(ref, ovRef);
    const order = snap.exists ? (snap.data() as Doc) : null;
    // Another store's order is reported as not found: nothing about it is shared.
    if (!order || !isMine(order, me.uid)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
    const overlay = ovSnap.exists ? (ovSnap.data() as Doc) : null;
    const decision = decideReady(order, isStaffCancelled(overlay));
    if (decision.kind === "refuse") {
      throw new VendorError(decision.code, 409, decision.code === "INVALID_STATE" ? "Only a packed order can be marked ready for pickup." : undefined);
    }
    if (decision.kind === "noop") return { order, overlay };

    const now = Date.now();
    const pickupCode = newPickupCode();
    const patch: Doc = {
      status: "READY_FOR_PICKUP",
      vendorStatus: "READY_FOR_PICKUP",
      vendorReadyAt: now,
      updatedAt: now,
      // Pickup code: the order keeps only a hash, bound to this order and this store; the store keeps its own copy to show
      // the delivery partner.
      ...pickupCodeFields(orderId, pickupCode, me.uid, now),
      events: [...(Array.isArray(order.events) ? order.events : []), { at: now, actor: `Vendor ${vendor.storeName}`, event: "Order ready for pickup" }],
    };
    tx.update(ref, patch);
    tx.set(store.collection("vendors").doc(me.uid).collection("pickupCodes").doc(orderId), { code: pickupCode, issuedAt: now });
    return { order: { ...order, ...patch }, overlay };
  });

  await notifyOrderEventDeferred(orderId, "packed"); // once per order; never throws
  await runAfter("rider ready push", () => notifyRiderOfOrder(orderId, "ready")); // a rider who already has it is told it is ready (none: nothing)
  await runAfter("dispatch", () => dispatchReadyOrder(orderId)); // offers the order to riders (a no-op when a rider already has it); never throws
  const context = await flowContextFor(await loadVendor(me.uid), [result.order]);
  return { order: toVendorOrder(result.order, { uid: me.uid, isOffer: false, overlay: result.overlay, orderId, context: context(result.order) }) };
});

export const OPTIONS = preflight;

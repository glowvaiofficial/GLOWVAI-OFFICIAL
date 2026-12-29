// Staff resolution of a failed delivery, called by the signed internal route /api/shop/internal/delivery-resolve (the admin
// console asks; this code owns the order, its stock and its timeline). One transaction: order status, stock back to the
// store, coins back to the customer, timeline event the customer and vendor see, and a riderAudit entry.
import "server-only";
import { FieldValue, type DocumentReference } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { planRelease } from "@/lib/shop/platformStock";
import { readProductStock, writeStockChanges } from "@/lib/shop/platformStockTx";
import { firestoreRepo, wrapTx } from "@/lib/shop/growth/firestoreRepo";
import { releaseCoinsTx } from "@/lib/shop/pendingPayment";
import { VARIANT_ID_PATTERN, planVariantRelease, reservedProductIds } from "@/lib/shop/variants";
import { writeVariantStockChanges } from "@/lib/shop/variantStockTx";
import { notifyOrderEventById } from "@/lib/shop/orderEvents";
import { notifyRiderOfOrder, notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { planResolve } from "./failedRules";
import { RiderError } from "./errors";
import { ORDER_ID_RE } from "./assignments";
import type { Doc } from "./rules";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export interface ResolveResult {
  orderId: string;
  status: string;
  action: string;
  refundNeeded: boolean;
  codCashHeld: boolean;
}

export async function resolveFailedDelivery(input: { orderId: unknown; action: unknown; reason: unknown; partnerId?: unknown; actor: string }, now = Date.now()): Promise<ResolveResult> {
  const orderId = typeof input.orderId === "string" && ORDER_ID_RE.test(input.orderId) ? input.orderId : "";
  if (!orderId) throw new RiderError("NOT_FOUND", 404, "That order could not be found.");
  const store = db();
  const repo = firestoreRepo(store);
  const ref = store.collection("orders").doc(orderId);
  const result = await store.runTransaction(async (tx): Promise<ResolveResult> => {
    const snap = await tx.get(ref);
    const order = snap.exists ? (snap.data() as Doc) : null;
    let partner: { id: string; name: string; active: boolean } | null = null;
    if (typeof input.partnerId === "string" && input.partnerId) {
      const ps = await tx.get(store.collection("deliveryPartners").doc(input.partnerId));
      if (!ps.exists) throw new RiderError("NOT_FOUND", 404, "That delivery partner was not found.");
      partner = { id: ps.id, name: str(ps.get("name")), active: ps.get("active") === true };
    }
    const plan = planResolve(order, { action: input.action, reason: input.reason, partner });
    if (!plan.ok) throw new RiderError(plan.code, plan.status, plan.message);
    const o = order as Doc;

    const releases: { ref: DocumentReference; quantity: number }[] = [];
    let platformChanges: ReturnType<typeof planRelease> = [];
    let variantChanges: ReturnType<typeof planVariantRelease> = [];
    let coins: Awaited<ReturnType<typeof releaseCoinsTx>> | null = null;
    const reservation = (o.stockReservation ?? null) as { vendorUid?: unknown; items?: unknown; releasedAt?: unknown } | null;
    if (plan.releaseStock) {
      if (reservation && typeof reservation.vendorUid === "string" && reservation.vendorUid && !reservation.releasedAt && Array.isArray(reservation.items)) {
        const inventory = store.collection("vendors").doc(reservation.vendorUid).collection("vendorInventory");
        const lines = (reservation.items as { productId?: unknown; variantId?: unknown; quantity?: unknown }[])
          .map((it) => {
            const productId = String(it?.productId ?? "");
            const variantId = typeof it?.variantId === "string" && it.variantId ? it.variantId : null;
            return { key: variantId ? `${productId}::${variantId}` : productId, productId, variantId, quantity: Math.floor(Number(it?.quantity) || 0) };
          })
          .filter((it) => /^[A-Za-z0-9_-]{1,140}$/.test(it.productId) && (!it.variantId || VARIANT_ID_PATTERN.test(it.variantId)) && it.quantity > 0);
        if (lines.length) {
          const snaps = await tx.getAll(...lines.map((it) => inventory.doc(it.key)));
          snaps.forEach((s, i) => s.exists && releases.push({ ref: s.ref, quantity: lines[i].quantity }));
        }
      }
      const platformStock = await readProductStock(tx, store, reservedProductIds(reservation));
      platformChanges = planRelease(reservation, platformStock);
      variantChanges = planVariantRelease(reservation, platformStock);
      if (typeof o.userId === "string" && o.userId) {
        coins = await releaseCoinsTx(wrapTx(tx, store), (path) => repo.ref(path), o, { uid: o.userId, orderId, reason: `Coins returned for order ${orderId}`, actor: "glowvai", now });
      }
    }

    const events = Array.isArray(o.events) ? o.events : [];
    const patch: Doc = {
      status: plan.toStatus,
      updatedAt: now,
      deliveryException: { ...((o.deliveryException ?? {}) as Doc), status: "RESOLVED", resolution: plan.action, resolvedAt: now, resolvedBy: input.actor.slice(0, 80), resolutionReason: plan.reason },
      events: [...events, { at: now, actor: "GlowVai", event: plan.event, status: plan.toStatus }],
    };
    if (plan.action === "REATTEMPT") {
      patch.riderArrivedAt = null;
      patch.riderDepartedAt = null;
      patch.outForDeliveryAt = now;
      patch["deliveryCode.wrong"] = 0;
      patch["deliveryCode.lockedUntil"] = 0;
      if (plan.newPartner) {
        patch.deliveryPartnerId = plan.newPartner.id;
        patch.deliveryPartnerName = plan.newPartner.name;
        patch.riderAcceptedAt = null;
      }
    } else {
      patch.cancellationReason = plan.reason;
      patch.cancelledBy = "admin";
      if (plan.action === "RETURN_TO_STORE") patch.returnedToStoreAt = now;
      if (reservation) patch["stockReservation.releasedAt"] = now;
      if (plan.refundNeeded) patch.refundRequested = { at: now, reason: plan.reason, source: "delivery_failed" };
      if (coins) Object.assign(patch, coins.patch);
      for (const r of releases) tx.update(r.ref, { stock: FieldValue.increment(r.quantity), updatedAt: now });
      writeStockChanges(tx, store, platformChanges, now);
      writeVariantStockChanges(tx, store, variantChanges, now);
      coins?.commit();
    }
    tx.update(ref, patch);
    tx.set(store.collection("riderAudit").doc(), { at: now, actor: "staff", staff: input.actor.slice(0, 80), orderId, action: `FAILED_${plan.action}`, from: "DELIVERY_FAILED", to: plan.toStatus, reason: plan.reason, partnerId: plan.newPartner?.id ?? str(o.deliveryPartnerId) });
    return { orderId, status: plan.toStatus, action: plan.action, refundNeeded: plan.refundNeeded, codCashHeld: Boolean(o.cashCollectedAt || o.codSplit) && plan.action !== "REATTEMPT" };
  });
  if (result.action === "REATTEMPT") await notifyOrderEventById(orderId, "out_for_delivery");
  else {
    const back = result.action === "RETURN_TO_STORE";
    await Promise.all([
      notifyOrderEventById(orderId, "cancelled"),
      notifyStoreOfOrder(orderId, back ? "returned" : "staff_cancelled"),
      notifyRiderOfOrder(orderId, back ? "returned" : "cancelled"),
    ]);
  }
  return result;
}

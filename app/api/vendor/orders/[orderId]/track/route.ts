import { db } from "@/lib/shop/server";
import { routeBetween } from "@/lib/shop/routing";
import { routedEtaMinutes, vendorLocation } from "@/lib/shop/tracking";
import { riderApproach } from "@/lib/rider/approach";
import { customerLocation, dropCoords, haversineKm } from "@/lib/rider/rules";
import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { riderOf } from "@/lib/vendor/orderFlow";
import { isMine, isStaffCancelled } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { pointForStore, trackStage, trackTimes } from "@/lib/vendor/track";
import { riderSelfie } from "@/lib/vendor/riderPhoto";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");

// MY order on its way: the rider coming to the store, then going to the customer, until it is delivered (lib/vendor/track.ts says
// what is left out). Reads only. Limit: 30 a minute per store.
export const GET = vendorRoute<{ orderId: string }>({ route: "order-track", ip: perMinute(300), user: perMinute(30) }, async ({ me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const rec = await loadVendor(me.uid);
  if (!operatorOf(rec).approved) throw new VendorError("NOT_APPROVED", 403);
  const store = db();
  const [snap, overlaySnap] = await store.getAll(store.collection("orders").doc(orderId), store.collection("admin_orders").doc(orderId));
  const order = snap.exists ? (snap.data() as Doc) : null;
  if (!order || !isMine(order, me.uid)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const cancelled = isStaffCancelled(overlaySnap.data() as Doc | undefined);
  const stage = trackStage(order, cancelled);
  const at = rec.app ? vendorLocation(rec.app, rec.overlay) : null;
  const partnerId = str(order.deliveryPartnerId);
  const live = stage === "TO_STORE" || stage === "AT_STORE" || stage === "TO_CUSTOMER" || stage === "AT_CUSTOMER";

  const [partner, trip, coming, photo] = await Promise.all([
    partnerId ? store.collection("deliveryPartners").doc(partnerId).get() : null,
    partnerId && stage === "TO_CUSTOMER" ? store.collection("riderLocations").doc(partnerId).get() : null,
    partnerId && (stage === "TO_STORE" || stage === "AT_STORE") ? riderApproach(store, partnerId) : null,
    partnerId && live ? riderSelfie(partnerId) : null,
  ]);
  const out = trip ? customerLocation(order, trip.exists ? (trip.data() as Doc) : null, Date.now()) : null;
  const rider = coming ?? out;
  const home = dropCoords(order);
  const km = out && home ? haversineKm(out, home) : null;
  const shown = pointForStore(stage, rider, km);

  let eta: { minutes: number; km: number | null } | null = null;
  let polyline: string | null = null;
  const to = stage === "TO_STORE" ? at : stage === "TO_CUSTOMER" ? home : null;
  const road = rider && to ? await routeBetween(rider, to).catch(() => null) : null;
  if (road) {
    // The distance to the customer is not sent: with the position it would point at the house.
    eta = stage === "TO_STORE" ? { minutes: Math.max(1, road.durationMin), km: Math.round(road.distanceM / 100) / 10 } : { minutes: Math.max(1, routedEtaMinutes(road.durationMin)), km: null };
    if (stage === "TO_STORE") polyline = road.polyline;
  }
  const who = riderOf(order, str(partner?.get("vehicle")) || str(partner?.get("vehicleType")));
  const address = (order.shippingAddress ?? {}) as Doc;
  return {
    track: {
      stage,
      rider: who ? { ...who, hasPhoto: photo !== null } : null,
      eta,
      point: shown ? { ...shown, updatedAt: out?.updatedAt ?? (Number(partner?.get("lastLocAt")) || Date.now()) } : null,
      store: at,
      polyline,
      customerArea: str(address.area).trim() || str(address.city).trim(),
      times: trackTimes(order, cancelled),
    },
  };
});

export const OPTIONS = preflight;

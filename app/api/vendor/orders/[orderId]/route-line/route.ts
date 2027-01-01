import { db } from "@/lib/shop/server";
import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { isMine } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { riderApproach } from "@/lib/rider/approach";
import { ORDER_ID_RE } from "@/lib/vendor/validation";
import { vendorLocation } from "@/lib/shop/tracking";
import { routeBetween } from "@/lib/shop/routing";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

// The road from the assigned delivery partner to MY store before pickup, for the store's map. Same data and privacy
// rules as rider-eta: the partner's position is rounded to about 110 m, never the exact point, name or phone.
// { line: null } when there is nothing to draw (no partner yet, no recent position, picked up, no store location).
export const GET = vendorRoute<{ orderId: string }>({ route: "route-line", ip: perMinute(300), user: perMinute(30) }, async ({ me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const store = db();
  const snap = await store.collection("orders").doc(orderId).get();
  const order = snap.exists ? (snap.data() as Doc) : null;
  if (!order || !isMine(order, me.uid)) throw new VendorError("NOT_FOUND", 404, "We could not find that order.");
  const partnerId = typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : "";
  const beforePickup = order.status === "PACKED" || order.status === "READY_FOR_PICKUP";
  if (!partnerId || !beforePickup) return { line: null };
  const [rider, rec] = await Promise.all([riderApproach(store, partnerId), loadVendor(me.uid)]);
  const at = rec.app ? vendorLocation(rec.app, rec.overlay) : null;
  if (!rider || !at) return { line: null };
  const { lat, lng } = rider;
  const route = await routeBetween({ lat, lng }, at);
  if (!route) return { line: null };
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    line: { polyline: route.polyline, minutes: route.durationMin, km: Math.round((route.distanceM / 1000) * 10) / 10, rider: { lat: round(lat), lng: round(lng) }, store: at },
  };
});

export const OPTIONS = preflight;

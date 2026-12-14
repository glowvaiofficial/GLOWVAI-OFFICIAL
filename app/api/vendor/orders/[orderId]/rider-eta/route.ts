import { db } from "@/lib/shop/server";
import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { isMine } from "@/lib/vendor/orders";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { ORDER_ID_RE } from "@/lib/vendor/validation";
import { vendorLocation } from "@/lib/shop/tracking";
import { routeBetween } from "@/lib/shop/routing";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;
const FRESH_MS = 3 * 60_000;

// How far the delivery partner is from MY store before pickup: road minutes and kilometres, plus the road line and the
// partner's position rounded to about 110 m. The exact point, name and phone are never sent to the store. { eta: null } when there is nothing to say (no partner yet, no recent
// position, picked up already, no store location on file).
export const GET = vendorRoute<{ orderId: string }>({ route: "rider-eta", ip: perMinute(300), user: perMinute(30) }, async ({ me, params }) => {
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
  if (!partnerId || !beforePickup) return { eta: null };
  const [loc, rec] = await Promise.all([store.collection("riderLocations").doc(partnerId).get(), loadVendor(me.uid)]);
  const l = loc.exists ? (loc.data() as Doc) : null;
  const at = rec.app ? vendorLocation(rec.app, rec.overlay) : null;
  const lat = Number(l?.lat);
  const lng = Number(l?.lng);
  const updatedAt = Number(l?.updatedAt);
  if (!l || !at || !Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(updatedAt) || Date.now() - updatedAt > FRESH_MS) return { eta: null };
  const route = await routeBetween({ lat, lng }, at);
  if (!route) return { eta: null };
  // The road the partner is taking to this store, and the partner's position rounded to about 110 m (3 decimals), so the
  // store can watch the approach. Never the exact point, name or phone.
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    eta: { minutes: route.durationMin, km: Math.round((route.distanceM / 1000) * 10) / 10 },
    line: { polyline: route.polyline, rider: { lat: round(lat), lng: round(lng) }, store: at },
  };
});

export const OPTIONS = preflight;

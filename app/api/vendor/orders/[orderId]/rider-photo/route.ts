import { NextResponse } from "next/server";
import { db } from "@/lib/shop/server";
import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { isMine, isStaffCancelled } from "@/lib/vendor/orders";
import { riderSelfie } from "@/lib/vendor/riderPhoto";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { trackStage } from "@/lib/vendor/track";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

// The photo of the rider who carries MY order, while they carry it: the store can check who takes the parcel. Limit: 30 a minute.
export const GET = vendorRoute<{ orderId: string }>({ route: "rider-photo", ip: perMinute(300), user: perMinute(30) }, async ({ me, params }) => {
  const none = () => new VendorError("NOT_FOUND", 404, "There is no photo for this order.");
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw none();
  if (!operatorOf(await loadVendor(me.uid)).approved) throw new VendorError("NOT_APPROVED", 403);
  const store = db();
  const [snap, overlay] = await store.getAll(store.collection("orders").doc(orderId), store.collection("admin_orders").doc(orderId));
  const order = snap.exists ? (snap.data() as Record<string, unknown>) : null;
  if (!order || !isMine(order, me.uid) || typeof order.deliveryPartnerId !== "string" || !order.deliveryPartnerId) throw none();
  if (["WAITING", "DELIVERED", "ENDED"].includes(trackStage(order, isStaffCancelled(overlay.data())))) throw none();
  const photo = await riderSelfie(order.deliveryPartnerId);
  if (!photo) throw none();
  return new NextResponse(new Uint8Array(photo.bytes), { headers: { "Content-Type": photo.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});

export const OPTIONS = preflight;

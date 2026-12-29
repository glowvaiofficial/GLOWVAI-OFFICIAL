import { NextRequest } from "next/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { notifyRiderAddressChanged } from "@/lib/shop/roleNotify";
import { json, limitByIp, db } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { addressRefusal, changedParts, parseAddressFix } from "@/lib/shop/staffFix";
import { isStaffCancelled } from "@/lib/vendor/orders";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

// Server-to-server only: staff correct where a live order is delivered, after the customer asked. The pincode never changes.
// Signed with INTERNAL_API_SECRET. Body: { orderId, streetAddress?, landmark?, recipientName?, phoneNumber?, clearPin? }.
// The answer and the history name the changed parts only, never the address or the phone.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-order-address", 30);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > 2048) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: verified.reason === "STALE" ? "Request timestamp is missing or more than 5 minutes off." : "Request signature is not valid." }, 401);
  let body: Doc | null;
  try {
    body = JSON.parse(raw) as Doc | null;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }
  const orderId = body?.orderId;
  if (!body || typeof orderId !== "string" || !ORDER_ID_RE.test(orderId)) return json({ ok: false, code: "BAD_REQUEST", error: "orderId is missing or invalid." }, 400);
  const fix = parseAddressFix(body);
  if (!fix.ok) return json({ ok: false, code: "BAD_REQUEST", error: fix.error }, 400);

  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const changed = changedParts(fix.value);
  try {
    const out = await store.runTransaction(async (tx) => {
      const [snap, ovSnap] = await tx.getAll(ref, store.collection("admin_orders").doc(orderId));
      const order = snap.exists ? (snap.data() as Doc) : null;
      const refusal = addressRefusal(order, isStaffCancelled(ovSnap.exists ? (ovSnap.data() as Doc) : null), fix.value);
      if (refusal || !order) return { refusal: refusal ?? "That order could not be found." };
      const v = fix.value;
      const now = Date.now();
      const patch: Doc = { updatedAt: now, events: [...(Array.isArray(order.events) ? order.events : []), { at: now, actor: "GlowVai", event: `Delivery details corrected (${changed.join(", ")})` }] };
      if (v.streetAddress) {
        patch["shippingAddress.streetAddress"] = v.streetAddress;
        patch["shippingAddress.fullAddress"] = v.streetAddress;
      }
      if (v.landmark) patch["shippingAddress.landmark"] = v.landmark;
      if (v.recipientName) patch["shippingAddress.recipientName"] = v.recipientName;
      if (v.phoneNumber) patch["shippingAddress.phoneNumber"] = v.phoneNumber;
      // The rider's app reads these two first when an order has them.
      if (v.recipientName && order.customerName) patch.customerName = v.recipientName;
      if (v.phoneNumber && order.customerPhone) patch.customerPhone = v.phoneNumber;
      if (v.clearPin) patch.customerLocation = null;
      tx.update(ref, patch);
      return { refusal: null, riderId: typeof order.deliveryPartnerId === "string" ? order.deliveryPartnerId : "" };
    });
    if (out.refusal !== null) return json({ ok: false, code: "INVALID_STATE", error: out.refusal }, 409);
    const { riderId } = out;
    if (riderId) deferAfterResponse(() => notifyRiderAddressChanged(riderId, orderId));
    return json({ ok: true, orderId, changed, riderTold: Boolean(riderId) });
  } catch {
    return json({ ok: false, code: "INTERNAL_ERROR", error: "The change could not be saved. Nothing was changed. Try again." }, 500);
  }
}

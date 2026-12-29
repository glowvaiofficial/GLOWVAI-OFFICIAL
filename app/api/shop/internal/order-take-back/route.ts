import { FieldValue } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { notifyRiderCancelled, notifyStoreTakenBack } from "@/lib/shop/roleNotify";
import { json, limitByIp, db } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { takeBackRefusal } from "@/lib/shop/staffFix";
import { giveBackTx } from "@/lib/vendor/giveBack";
import { notifyOfferPool } from "@/lib/vendor/notify";
import { isStaffCancelled, orderPincode } from "@/lib/vendor/orders";
import { ORDER_ID_RE } from "@/lib/vendor/validation";
import { forgetRings } from "../ring-offer/ringOffer";

export const dynamic = "force-dynamic";
// The other stores are rung after the answer, for as long as the new offer lasts (lib/vendor/notify.ts keepRinging).
export const maxDuration = 300;

type Doc = Record<string, unknown>;

// Server-to-server only: staff take an accepted order back from a store that does not answer, before the rider has the parcel.
// The store's stock goes back and the other stores are asked. Signed with INTERNAL_API_SECRET. Body: { orderId, reason }.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-order-take-back", 30);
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
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  if (reason.length < 3 || /[<>]/.test(reason)) return json({ ok: false, code: "BAD_REQUEST", error: "Write the reason (at least 3 characters)." }, 400);

  const store = db();
  try {
    const out = await store.runTransaction(async (tx) => {
      const ovRef = store.collection("admin_orders").doc(orderId);
      const [snap, ovSnap] = await tx.getAll(store.collection("orders").doc(orderId), ovRef);
      const order = snap.exists ? (snap.data() as Doc) : null;
      const overlay = ovSnap.exists ? (ovSnap.data() as Doc) : null;
      const refusal = takeBackRefusal(order, isStaffCancelled(overlay));
      if (refusal || !order) return { refusal: refusal ?? "That order could not be found." };
      const uid = String(order.vendorUid);
      const riderId = await giveBackTx(tx, store, {
        orderId, order, uid, reason: "OTHER", note: reason, now: Date.now(),
        actor: "GlowVai", event: "GlowVai took the order back from the store; offered to other stores", by: "staff",
      });
      // A step staff had marked by hand would keep showing on top of the order's new state.
      if (overlay?.fulfilment) tx.update(ovRef, { fulfilment: FieldValue.delete(), delivery: FieldValue.delete() });
      return { refusal: null, uid, riderId, pincode: orderPincode(order) };
    });
    if (out.refusal !== null) return json({ ok: false, code: "INVALID_STATE", error: out.refusal }, 409);
    const { uid, riderId, pincode } = out;
    deferAfterResponse(async () => {
      await forgetRings(store, orderId);
      if (riderId) await notifyRiderCancelled(riderId, orderId);
      await notifyStoreTakenBack(uid, orderId);
      await notifyOfferPool(store, orderId, pincode);
    });
    return json({ ok: true, orderId, status: "PLACED", riderReleased: Boolean(riderId) });
  } catch {
    return json({ ok: false, code: "INTERNAL_ERROR", error: "The change could not be saved. Nothing was changed. Try again." }, 500);
  }
}

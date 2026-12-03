import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { ORDER_ID_PATTERN, type Doc } from "@/lib/shop/orderState";
import { RETURN_COLLECTION } from "@/lib/shop/returns";
import { expireIfStale } from "@/lib/shop/pendingOrders";
import { syncOrderNotifications } from "@/lib/shop/orderEvents";
import { buildOutcomeView } from "@/lib/shop/orderOutcome";

export const dynamic = "force-dynamic";

// How one order ended and where its refund stands, for the signed-in customer's own order only: who cancelled it, the
// reason, whether stock and coins came back, and the refund (amount, step, masked reference, timeline). Built by
// lib/shop/orderOutcome.ts from an allow-list: no payment ids, vendor ids or staff names leave the server.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "order-outcome", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  const userLimited = limitByUser(customer.uid, "order-outcome", 120);
  if (userLimited) return userLimited;

  const { id } = await params;
  if (!ORDER_ID_PATTERN.test(id)) return json({ ok: false, error: "Order not found." }, 404);
  const store = db();
  const [snap, overlaySnap] = await store.getAll(store.collection("orders").doc(id), store.collection("admin_orders").doc(id));
  let order = snap.data() as Doc | undefined;
  if (!snap.exists || !order || order.userId !== customer.uid) return json({ ok: false, error: "Order not found." }, 404);
  if (await expireIfStale(store, id, order)) {
    order = (await store.collection("orders").doc(id).get()).data() as Doc | undefined;
    if (!order) return json({ ok: false, error: "Order not found." }, 404);
  }
  const overlay = overlaySnap.exists ? (overlaySnap.data() as Doc) : null;
  await syncOrderNotifications(id, order, overlay);
  const returnsSnap = await store.collection(RETURN_COLLECTION).where("uid", "==", customer.uid).where("orderId", "==", id).limit(20).get();
  const returns = returnsSnap.docs.map((d) => d.data() as Doc);
  return json({ ok: true, outcome: buildOutcomeView(id, order, overlay, returns) });
}

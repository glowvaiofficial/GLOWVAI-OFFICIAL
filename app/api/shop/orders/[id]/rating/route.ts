import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByIpShared, limitByUser, limitByUserShared } from "@/lib/shop/server";
import { ORDER_ID_PATTERN, type Doc } from "@/lib/shop/orderState";
import { canEditRating, decideRating, lowRatingTicket, lowRatingTicketId, ownRating, parseDeliveryRating } from "@/lib/shop/deliveryRating";

export const dynamic = "force-dynamic";

// The customer's rating of one delivery. Their own delivered order only; changeable for seven days. Stored on the order for
// the team (never shown to the store or the delivery partner). One or two stars also opens a help request, once per order.

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "order-rating-get", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "order-rating-get", 60);
  if (userLimited) return userLimited;
  const { id } = await params;
  if (!ORDER_ID_PATTERN.test(id)) return json({ ok: false, error: "Order not found." }, 404);
  const snap = await db().collection("orders").doc(id).get();
  const order = snap.data() as Doc | undefined;
  if (!order || order.userId !== customer.uid) return json({ ok: false, error: "Order not found." }, 404);
  return json({ ok: true, rating: ownRating(order), canEdit: canEditRating(order, Date.now()) });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = await limitByIpShared(req, "order-rating", 30, 60_000);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = await limitByUserShared(customer.uid, "order-rating", 20, 60 * 60 * 1000, "You have sent several ratings recently. Try again in an hour.");
  if (userLimited) return userLimited;
  const { id } = await params;
  if (!ORDER_ID_PATTERN.test(id)) return json({ ok: false, error: "Order not found." }, 404);
  const parsed = parseDeliveryRating(await req.json().catch(() => null));
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  const store = db();
  const ref = store.collection("orders").doc(id);
  const ticketRef = store.collection("admin_tickets").doc(lowRatingTicketId(id));
  const now = Date.now();
  const decision = await store.runTransaction(async (tx) => {
    const [snap, overlaySnap, ticketSnap] = await tx.getAll(ref, store.collection("admin_orders").doc(id), ticketRef);
    const d = decideRating(snap.data() as Doc | undefined, overlaySnap.exists ? (overlaySnap.data() as Doc) : null, customer.uid, parsed.value, now);
    if (d.status !== 200) return d;
    // Only this field: updatedAt orders the store's and the admin's lists.
    tx.update(ref, { deliveryRating: d.stored });
    if (d.openTicket && !ticketSnap.exists) tx.create(ticketRef, lowRatingTicket(id, customer.uid, parsed.value, now));
    return d;
  });
  if (decision.status !== 200) return json({ ok: false, error: decision.error }, decision.status);
  return json({ ok: true, rating: parsed.value, canEdit: true });
}

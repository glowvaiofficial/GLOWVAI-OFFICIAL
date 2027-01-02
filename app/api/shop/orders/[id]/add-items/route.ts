import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { addItemsCore } from "@/lib/shop/addItemsCore";
import { ADD_MAX_LINES, ADD_MAX_QTY } from "@/lib/shop/addItems";
import { parseCartLines } from "@/lib/shop/variants";
import { invalidateOrdersCache } from "@/lib/shop/ordersCache";
import { RESTRICTED_COLLECTION, RESTRICTED_MESSAGE, isCustomerRestricted } from "@/lib/shop/restriction";
import { startAddOnPayment } from "@/lib/shop/addOnPayment";
import { notifyStoreOfOrder } from "@/lib/shop/roleNotify";
import { runAfter } from "@/lib/shop/timing";
import { maintenanceRefusal } from "@/lib/shop/maintenance";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Adds items to the customer's own order until it is packed. Body: { lines: [{ productId, variantId?, quantity }], requestId }.
// Prices and stock come from the catalogue, never the request. An order paid online answers with `payment` (a Razorpay order
// for the extra): nothing is added until ./confirm, or the webhook, sees it paid.
const ORDER_ID = /^[A-Za-z0-9_-]{1,60}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = limitByIp(req, "add-items", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "add-items", 10);
  if (userLimited) return userLimited;
  const paused = await maintenanceRefusal(db());
  if (paused) return json(paused.body, paused.status);

  const { id } = await params;
  if (!ORDER_ID.test(id)) return json({ ok: false, error: "Order not found." }, 404);
  const raw = await req.text();
  if (raw.length > 10_000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: { lines?: unknown; requestId?: unknown } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the items as JSON." }, 400);
  }
  if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > ADD_MAX_LINES) return json({ ok: false, error: "Choose the items to add." }, 400);
  if (typeof body.requestId !== "string" || !REQUEST_ID.test(body.requestId)) return json({ ok: false, error: "Missing request id." }, 400);
  const parsed = parseCartLines(body.lines, ADD_MAX_QTY);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);

  // A customer the team has restricted cannot order, so they cannot add to an order either.
  const [user, overlay] = await Promise.all([db().collection("users").doc(customer.uid).get(), db().collection(RESTRICTED_COLLECTION).doc(customer.uid).get()]);
  if (isCustomerRestricted(user.data(), overlay.data())) return json({ ok: false, code: "ACCOUNT_RESTRICTED", error: RESTRICTED_MESSAGE }, 403);

  const result = await addItemsCore(db(), { uid: customer.uid, orderId: id, lines: parsed.lines, requestId: body.requestId });
  if (!result.ok) return json({ ok: false, code: result.code, error: result.error, ...(result.unavailableProductIds ? { unavailableProductIds: result.unavailableProductIds } : {}) }, result.status);
  if (result.duePaise !== undefined) {
    const started = await startAddOnPayment(db(), { uid: customer.uid, orderId: id, requestId: body.requestId, lines: parsed.lines, paise: result.duePaise });
    if (!started.ok) return json({ ok: false, code: "PAYMENT_NOT_STARTED", error: started.error }, started.status);
    return json({ ok: true, replay: false, due: result.duePaise / 100, pricing: result.pricing, payment: started.payment });
  }
  invalidateOrdersCache(customer.uid);
  if (!result.replay) await runAfter("add items: tell store", () => notifyStoreOfOrder(id, "items_added"));
  return json({ ok: true, replay: result.replay, pricing: result.pricing, items: result.items });
}

import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIpShared, limitByUserShared } from "@/lib/shop/server";
import { verifyPaymentSignature } from "@/lib/shop/razorpay";
import { settleAddOn } from "@/lib/shop/addOnPayment";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// After the customer paid for items added to a paid order. Body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }.
// The signature proves the payment; the items, the price and the order come from the saved request. Safe to call twice.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ipLimited = await limitByIpShared(req, "add-items-confirm", 30);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = await limitByUserShared(customer.uid, "add-items-confirm", 30);
  if (userLimited) return userLimited;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const razorpayOrderId = String(body?.razorpay_order_id ?? "");
  const paymentId = String(body?.razorpay_payment_id ?? "");
  if (!verifyPaymentSignature(razorpayOrderId, paymentId, String(body?.razorpay_signature ?? ""))) {
    return json({ ok: false, error: "We could not confirm this payment. If money was taken, our team will send it back." }, 400);
  }
  const done = await settleAddOn(db(), { razorpayOrderId, paymentId, uid: customer.uid });
  if (done.state === "NOT_FOUND" || done.orderId !== id) return json({ ok: false, error: "Order not found." }, 404);
  if (done.state === "REFUND_DUE") return json({ ok: false, code: "REFUND_DUE", error: `Your order was already packed or the item ran out, so it was not added. We will send back ₹${done.paise / 100}.` }, 409);
  return json({ ok: true });
}

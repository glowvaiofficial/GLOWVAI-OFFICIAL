import { NextRequest } from "next/server";
import { publicReviewId } from "@/lib/shop/reviewRules";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";

export const dynamic = "force-dynamic";

// "Report" on a product review or a delivery-chat message (Google Play user-generated content rule). The report is a
// moderation note for the GlowVai team: it hides nothing by itself. One report per person per item (the id says so),
// so repeated taps are harmless. A review is checked to exist; a chat message must belong to the reporter's own order.
const KINDS = ["review", "chat"] as const;
const REASONS = ["abusive", "spam", "personal_info", "fake", "other"] as const;
const ID = /^[A-Za-z0-9_.-]{1,160}$/;
const ORDER_ID = /^[A-Za-z0-9_-]{1,60}$/;

export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "content-report", 40);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "content-report", 10);
  if (userLimited) return userLimited;
  const raw = await req.text();
  if (raw.length > 2000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the report as JSON." }, 400);
  }
  const kind = KINDS.find((k) => k === body.kind);
  const reason = REASONS.find((r) => r === body.reason);
  const targetId = typeof body.targetId === "string" ? body.targetId : "";
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  if (!kind || !reason || !ID.test(targetId)) return json({ ok: false, error: "Choose what you are reporting and why." }, 400);
  const store = db();
  if (kind === "review") {
    // The app only knows the public review id (a one-way hash), so find the review among the product's reviews.
    const productId = typeof body.productId === "string" ? body.productId : "";
    if (!ID.test(productId)) return json({ ok: false, error: "That review is no longer there." }, 404);
    const snap = await store.collection("reviews").where("productId", "==", productId).limit(500).get();
    if (!snap.docs.some((d) => publicReviewId(d.id) === targetId)) return json({ ok: false, error: "That review is no longer there." }, 404);
  } else {
    if (!ORDER_ID.test(orderId)) return json({ ok: false, error: "Order not found." }, 404);
    const order = (await store.collection("orders").doc(orderId).get()).data();
    if (!order || order.userId !== customer.uid) return json({ ok: false, error: "Order not found." }, 404);
    if (!(await store.collection("orders").doc(orderId).collection("chat").doc(targetId).get()).exists) return json({ ok: false, error: "That message is no longer there." }, 404);
  }
  try {
    await store
      .collection("contentReports")
      .doc(`${customer.uid}__${kind}__${orderId ? `${orderId}__` : ""}${targetId}`.slice(0, 400))
      .create({ kind, reason, targetId, orderId: orderId || null, productId: kind === "review" ? String(body.productId) : null, reporterUid: customer.uid, status: "OPEN", createdAt: Date.now() });
  } catch (e) {
    // Already reported by this person: the report stands, so say it worked.
    if ((e as { code?: number }).code !== 6) return json({ ok: false, error: "We could not send your report. Please try again." }, 500);
  }
  return json({ ok: true });
}

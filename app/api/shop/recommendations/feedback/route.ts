import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";

export const dynamic = "force-dynamic";

// One document per customer and product: recommendationFeedback/{uid}__{productId}. "clear" removes the signal.
const PRODUCT_ID_RE = /^[A-Za-z0-9_-]{1,140}$/;
// "report" = "this does not suit me or is unsuitable": it counts as a dislike (never shown again) and is also kept as a report for review.
const SIGNALS = ["like", "dislike", "report", "clear"] as const;

export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "reco-feedback", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "reco-feedback", 30);
  if (userLimited) return userLimited;

  const raw = await req.text();
  if (raw.length > 1_000) return json({ ok: false, error: "That request is too big." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the request as JSON." }, 400);
  }
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  const productId = typeof b.productId === "string" ? b.productId : "";
  const signal = b.signal;
  if (!PRODUCT_ID_RE.test(productId)) return json({ ok: false, error: "That product is not valid." }, 400);
  if (typeof signal !== "string" || !(SIGNALS as readonly string[]).includes(signal)) return json({ ok: false, error: "Choose like, dislike, report or clear." }, 400);

  const store = db();
  const product = await store.collection("products").doc(productId).get();
  if (!product.exists) return json({ ok: false, error: "That product was not found." }, 404);

  const ref = store.collection("recommendationFeedback").doc(`${customer.uid}__${productId}`);
  if (signal === "clear") await ref.delete();
  else if (signal === "report") await ref.set({ uid: customer.uid, productId, signal: "dislike", reported: true, at: FieldValue.serverTimestamp() }, { merge: true });
  else await ref.set({ uid: customer.uid, productId, signal, reported: false, at: FieldValue.serverTimestamp() }, { merge: true });
  return json({ ok: true, productId, signal });
}

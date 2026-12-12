import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { OPEN_CLAIM_STATUSES, claimView, evaluateClaim, parseClaimBody } from "@/lib/shop/beautyProtection";

export const dynamic = "force-dynamic";

// Beauty Protection claims: a review queue only. Fee 0, no refund is promised. GET lists the signed-in customer's own
// claims; POST files one for an item of their own delivered order. The server fills identity, names and times.
const COLLECTION = "beautyProtectionClaims";

async function signedIn(req: NextRequest) {
  const customer = await customerFrom(req);
  if (!customer) return { error: json({ ok: false, error: "Sign in again to continue." }, 401) } as const;
  const gate = requirePhoneAccount(customer);
  if (gate) return { error: gate } as const;
  return { customer } as const;
}

export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "bp-claims-get", 60);
  if (ipLimited) return ipLimited;
  const got = await signedIn(req);
  if ("error" in got) return got.error;
  const userLimited = limitByUser(got.customer.uid, "bp-claims-get", 30);
  if (userLimited) return userLimited;
  const orderId = req.nextUrl.searchParams.get("orderId");
  const snap = await db().collection(COLLECTION).where("userId", "==", got.customer.uid).limit(100).get();
  let claims = snap.docs.map((d) => claimView(d.id, d.data()));
  if (orderId) claims = claims.filter((c) => c.orderId === orderId);
  claims.sort((a, b) => b.createdAt - a.createdAt);
  return json({ ok: true, claims });
}

export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "bp-claims-post", 20);
  if (ipLimited) return ipLimited;
  const got = await signedIn(req);
  if ("error" in got) return got.error;
  const userLimited = limitByUser(got.customer.uid, "bp-claims-post", 5);
  if (userLimited) return userLimited;
  const raw = await req.text();
  if (raw.length > 6000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the claim as JSON." }, 400);
  }
  const parsed = parseClaimBody(body);
  if (!parsed.ok) return json({ ok: false, error: parsed.error, field: parsed.field }, 400);
  const { orderId, productId, reason, description, photos } = parsed.value;
  const store = db();
  const snap = await store.collection("orders").doc(orderId).get();
  const order = snap.data();
  if (!snap.exists || !order || order.userId !== got.customer.uid) return json({ ok: false, error: "Order not found." }, 404);
  const now = Date.now();
  const ref = store.collection(COLLECTION).doc();
  const query = store.collection(COLLECTION).where("userId", "==", got.customer.uid).where("orderId", "==", orderId).limit(50);
  type Verdict = ReturnType<typeof evaluateClaim>;
  let verdict: Verdict | null = null;
  let doc: Record<string, unknown> = {};
  // One open claim per (order, product): the check and the create run in one transaction, so two taps cannot both win.
  await store.runTransaction(async (tx) => {
    const openSnap = await tx.get(query);
    const openProductIds = new Set<string>();
    for (const d of openSnap.docs) {
      const c = d.data();
      if ((OPEN_CLAIM_STATUSES as readonly string[]).includes(String(c.status))) openProductIds.add(String(c.productId));
    }
    verdict = evaluateClaim({ order, now, productId, openProductIds });
    if (!verdict.ok) return;
    doc = {
      userId: got.customer.uid,
      orderId,
      productId,
      productName: verdict.productName,
      reason,
      description,
      photos,
      status: "SUBMITTED",
      fee: 0,
      createdAt: now,
      updatedAt: now,
      history: [{ status: "SUBMITTED", at: now, by: "customer" }],
    };
    tx.set(ref, doc);
  });
  const v = verdict as Verdict | null;
  if (!v) return json({ ok: false, error: "Try again." }, 500);
  if (!v.ok) return json({ ok: false, code: v.code, error: v.error }, v.status);
  return json({ ok: true, claims });
}

export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "bp-claims-post", 20);
  if (ipLimited) return ipLimited;
  const got = await signedIn(req);
  if ("error" in got) return got.error;
  const userLimited = limitByUser(got.customer.uid, "bp-claims-post", 5);
  if (userLimited) return userLimited;
  const raw = await req.text();
  if (raw.length > 6000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the claim as JSON." }, 400);
  }
  const parsed = parseClaimBody(body);
  if (!parsed.ok) return json({ ok: false, error: parsed.error, field: parsed.field }, 400);
  const { orderId, productId, reason, description, photos } = parsed.value;
  const store = db();
  const snap = await store.collection("orders").doc(orderId).get();
  const order = snap.data();
  if (!snap.exists || !order || order.userId !== got.customer.uid) return json({ ok: false, error: "Order not found." }, 404);
  const openSnap = await store.collection(COLLECTION).where("userId", "==", got.customer.uid).where("orderId", "==", orderId).limit(50).get();
  const openProductIds = new Set<string>();
  for (const d of openSnap.docs) {
    const c = d.data();
    if ((OPEN_CLAIM_STATUSES as readonly string[]).includes(String(c.status))) openProductIds.add(String(c.productId));
  }
  const now = Date.now();
  const verdict = evaluateClaim({ order, now, productId, openProductIds });
  if (!verdict.ok) return json({ ok: false, code: verdict.code, error: verdict.error }, verdict.status);
  // One open claim per (order, product): a deterministic id makes the create itself the lock, so two taps cannot both win.
  const ref = store.collection(COLLECTION).doc(`${orderId}_${productId}_${now}`.slice(0, 200));
  const lock = store.collection("beautyProtectionClaimLocks").doc(`${got.customer.uid}_${orderId}_${productId}`.slice(0, 200));
  const doc = {
    userId: got.customer.uid,
    orderId,
    productId,
    productName: verdict.productName,
    reason,
    description,
    photos,
    status: "SUBMITTED",
    fee: 0,
    createdAt: now,
    updatedAt: now,
    history: [{ status: "SUBMITTED", at: now, by: "customer" }],
  };
  try {
    await store.runTransaction(async (tx) => {
      const held = await tx.get(lock);
      if (held.exists && held.data()?.open === true) throw new Error("ALREADY_OPEN");
      tx.set(lock, { open: true, claimId: ref.id, at: now });
      tx.set(ref, doc);
    });
  } catch (e) {
    if (e instanceof Error && e.message === "ALREADY_OPEN") return json({ ok: false, code: "ALREADY_OPEN", error: "You already have an open Beauty Protection claim for this item. We will review it." }, 409);
    throw e;
  }
  return json({ ok: true, claim: claimView(ref.id, doc) }, 201);
}

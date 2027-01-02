import { NextRequest } from "next/server";
import { requirePhoneAccount, customerFrom, db, json, limitByIp, limitByIpShared, limitByUser, limitByUserShared } from "@/lib/shop/server";
import { createRazorpayOrder, razorpayConfigured } from "@/lib/shop/razorpay";
import { placeOrderCore } from "@/lib/shop/orderCore";
import { timed } from "@/lib/shop/timing";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { clientSourceOf } from "@/lib/shop/clientSource";
import { clientShowsFees } from "@/lib/shop/orderRules";
import { billShownBy } from "@/lib/shop/bill";
import { FAR_APOLOGY, clientShowsPromise, promiseTimeOf } from "@/lib/promise/rules";
import { giftReasons, giftView } from "@/lib/shop/gifts";
import { freeAboveShownBy } from "@/glowvai-app/shared/pricing-rules.mjs";
import { maintenanceRefusal } from "@/lib/shop/maintenance";
import { heldUntil } from "@/lib/vendor/offerWindow";
import { parseOrderRequest } from "@/lib/shop/orderRequest";
import { compareNewestFirst, customerStatus, decodeOrderCursor, parseOrderFilter, parsePageLimit, toneOfStatus } from "@/lib/shop/orderHistory";
import { listCustomerOrderPage, type OrderPagingPort, type StoredOrderRow } from "@/lib/shop/orderPaging";
import { FieldPath, type DocumentData } from "firebase-admin/firestore";
import { RETURN_COLLECTION } from "@/lib/shop/returns";
import { PRODUCT_ID_PATTERN, REVIEWS, reviewIdFor } from "@/lib/shop/reviews";
import { canEditReview } from "@/lib/shop/reviewRules";
import { deliveredAtOf, toMillis, type Doc } from "@/lib/shop/orderState";
import { firestoreRepo } from "@/lib/shop/growth/firestoreRepo";
import { AFFILIATE_CONFIG } from "@/lib/shop/affiliate/config";
import { affiliateCodeForOrder } from "@/lib/shop/affiliate/store";
import { customerPaymentStatus } from "@/lib/shop/orderPayment";
import { idempotencyDocId, parseIdempotencyKey } from "@/lib/shop/pendingPayment";
import { expirePendingForCustomer, idempotentReplay } from "@/lib/shop/pendingOrders";
import { deviceIdOf } from "@/lib/shop/privacy/rules";
import { invalidateOrdersCache, ordersCacheKey, readOrdersCache, writeOrdersCache } from "@/lib/shop/ordersCache";

export const dynamic = "force-dynamic";
// Headroom for the order write and the payment start; the pushes run after the answer (after()).
// 300 s because the new-order ring repeats in the background until a store answers (lib/vendor/notify.ts).
export const maxDuration = 300;

// The signed-in customer's orders, newest first, with any admin decision applied.
// Without paging parameters this returns the most recent orders held (at most 100), as before.
// With ?filter=all|active|delivered|cancelled|returns&limit=1..50&cursor=... it returns one page:
// { orders, nextCursor, filter } where nextCursor is null on the last page. Pages are read from Firestore newest first
// (createdAt, then order id) and filtered as they are read, so every order of the customer can be reached. Each delivered
// order also carries `reviews`, the customer's own review state per product (so the rate prompt needs no extra calls),
// and every order carries `hasReturn`.
export async function GET(req: NextRequest) {
  // Limits sit well above the app's own refresh (every 12 s on the list, plus screens opened in a row).
  const ipLimited = limitByIp(req, "orders-get", 600);
  if (ipLimited) return withRetryAfter(ipLimited);
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "orders", 90);
  if (userLimited) return withRetryAfter(userLimited);

  const params = req.nextUrl.searchParams;
  const paged = params.has("limit") || params.has("cursor") || params.has("filter");
  const filter = parseOrderFilter(params.get("filter"));
  const limit = parsePageLimit(params.get("limit"));
  const cursor = decodeOrderCursor(params.get("cursor"));
  if (cursor === "invalid") return json({ ok: false, error: "Those orders could not be opened. Start again from the first page." }, 400);

  // Repeated taps within 5 seconds get the answer just built for this customer (never another customer's).
  const cacheKey = ordersCacheKey(customer.uid, paged ? filter : "legacy", paged ? limit : 100, params.get("cursor"));
  const cached = readOrdersCache(cacheKey);
  if (cached) return json(cached);

  const store = db();
  // Unpaid online orders past their payment window are closed first (stock and coins back), so the list shows them
  // as cancelled. Never throws. It runs beside the returns read, which does not depend on it.
  const [, returnedOrderIds] = await Promise.all([
    expirePendingForCustomer(store, customer.uid),
    returnedOrderIdsOf(customer.uid),
  ]);
  const overlays = new Map<string, Record<string, unknown>>();
  const overlayChecked = new Set<string>();
  // Reads the admin decisions for these orders that are not loaded yet, in one getAll.
  const loadOverlays = async (ids: string[]) => {
    const missing = ids.filter((id) => !overlayChecked.has(id));
    if (!missing.length) return;
    missing.forEach((id) => overlayChecked.add(id));
    for (const s of await store.getAll(...missing.map((id) => store.collection("admin_orders").doc(id)))) {
      if (s.exists) overlays.set(s.id, s.data() as Record<string, unknown>);
    }
  };

  if (!paged) {
    const snap = await store.collection("orders").where("userId", "==", customer.uid).limit(100).get();
    const rows = snap.docs.map((d) => ({ orderId: d.id, createdAt: toMillis(d.data().createdAt), data: d.data() }));
    rows.sort((a, b) => compareNewestFirst(a, b));
    await loadOverlays(rows.map((r) => r.orderId));
    const orders = rows.map((r) => orderView(r.orderId, r.data, overlays.get(r.orderId), returnedOrderIds.has(r.orderId)));
    const body = { ok: true, orders: await withReviewState(orders, orders.map((o) => o.status), customer.uid) };
    writeOrdersCache(cacheKey, customer.uid, body);
    return json(body);
  }

  const port: OrderPagingPort<OrderRow> = {
    async readBatch(uid, after, size) {
      // Only this customer's orders. The index is (userId ASC, createdAt DESC); document id breaks ties in the same order.
      let query = store.collection("orders").where("userId", "==", uid).orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc");
      if (after) query = query.startAfter(after.createdAt, after.orderId);
      const snap = await query.limit(size).get();
      return snap.docs.map((d) => ({ orderId: d.id, createdAt: toMillis(d.data().createdAt), data: d.data() }));
    },
    async classify(rows) {
      await loadOverlays(rows.map((r) => r.orderId));
      return rows.map((r) => ({
        status: customerStatus(String(r.data.status ?? ""), overlays.get(r.orderId)),
        hasReturn: returnedOrderIds.has(r.orderId),
      }));
    },
  };
  const page = await listCustomerOrderPage(port, customer.uid, { filter, limit, cursor });
  const orders = page.items.map((item) => orderView(item.orderId, item.data, overlays.get(item.orderId), item.hasReturn));
  // withReviewState reads reviews only when the page holds delivered orders.
  const body = { ok: true, orders: await withReviewState(orders, page.items.map((i) => i.status), customer.uid), nextCursor: page.nextCursor, filter };
  writeOrdersCache(cacheKey, customer.uid, body);
  return json(body);
}

// The customer's order ids that have a return request. A failed read must not fail the whole list: the return flag is
// then simply missing, and the error is logged without any customer data.
async function returnedOrderIdsOf(uid: string): Promise<Set<string>> {
  try {
    const snap = await db().collection(RETURN_COLLECTION).where("uid", "==", uid).limit(100).get();
    return new Set(snap.docs.map((d) => String((d.data() as Doc).orderId ?? "")));
  } catch (err) {
    console.error("[orders] returns read failed", err instanceof Error ? err.message : err);
    return new Set();
  }
}

// Tells the app when to try again after a rate-limit refusal.
function withRetryAfter<T extends Response>(res: T): T {
  res.headers.set("Retry-After", "15");
  return res;
}

type OrderRow = StoredOrderRow & { data: DocumentData };

// The order as the customer app shows it. Admin decisions (admin_orders) are applied on top of the shop status.
function orderView(orderId: string, o: DocumentData, overlay: Record<string, unknown> | undefined, hasReturn: boolean) {
  return {
    orderId: o.orderId ?? orderId,
    trackingId: o.trackingId ?? null,
    transactionId: o.transactionId ?? o.payment?.transactionId ?? null,
    vendorId: o.vendorId ?? null,
    status: customerStatus(String(o.status ?? ""), overlay),
    cancellationReason: (overlay?.cancellationReason as string | undefined) ?? o.cancellationReason ?? null,
    items: (o.items ?? []).map((it: Record<string, unknown>) => ({
      productId: it.productId,
      title: it.productName ?? it.title,
      brand: it.brand ?? "",
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      imageUrl: it.imageUrl ?? "",
      variantId: it.variantId ?? null,
      variantLabel: it.variantLabel ?? null,
    })),
    pricing: o.pricing ?? null,
    deliverySlot: o.deliverySlot ?? null,
    // Placed at night and still waiting for the stores to open: when they do. Null for every other order.
    opensAt: String(o.status ?? "") === "PLACED" ? heldUntil(o, Date.now()) : null,
    // The delivery time promised for this order, as it stands now. Null on orders placed without one.
    promise: promiseTimeOf(o.promise),
    ...(o.farApology === true ? { apology: FAR_APOLOGY } : {}),
    ...(o.gift ? { gift: giftView(giftReasons(o)) } : {}),
    payment: { method: o.payment?.method ?? "COD", status: customerPaymentStatus(o.payment?.status, overlay) },
    shippingAddress: o.shippingAddress ?? null,
    createdAt: o.createdAt ?? null,
    updatedAt: o.updatedAt ?? null,
    deliveredAt: deliveredAtOf(o),
    hasReturn,
    ...(o.refundProgram ? { refundProgram: { productId: String(o.refundProgram.productId ?? "") } } : {}),
  };
}

// Adds `reviews` (the customer's own review of each product, by product id) to delivered orders. Review ids are
// deterministic (productId__uid), so one getAll covers the whole page.
async function withReviewState<T extends { items: { productId: unknown }[]; orderId: unknown }>(
  list: T[],
  statuses: string[],
  uid: string,
): Promise<(T & { reviews: Record<string, { status: string; rating: number; canEdit: boolean }> })[]> {
  const wanted = new Set<string>();
  list.forEach((o, i) => {
    if (toneOfStatus(statuses[i]) !== "delivered") return;
    for (const it of o.items) if (typeof it.productId === "string" && PRODUCT_ID_PATTERN.test(it.productId)) wanted.add(it.productId);
  });
  const found = new Map<string, { status: string; rating: number; canEdit: boolean }>();
  if (wanted.size) {
    const ids = [...wanted];
    const snaps = await db().getAll(...ids.map((pid) => db().collection(REVIEWS).doc(reviewIdFor(pid, uid))));
    snaps.forEach((s, i) => {
      if (!s.exists) return;
      const d = s.data() as Doc;
      const edit = canEditReview({ createdAtMs: Number(d.createdAtMs), editCount: Number(d.editCount ?? 0) }, Date.now());
      found.set(ids[i], { status: String(d.status ?? "PENDING"), rating: Number(d.rating), canEdit: edit.ok });
    });
  }
  return list.map((o, i) => {
    const reviews: Record<string, { status: string; rating: number; canEdit: boolean }> = {};
    if (toneOfStatus(statuses[i]) === "delivered") {
      for (const it of o.items) {
        const pid = typeof it.productId === "string" ? it.productId : "";
        const r = found.get(pid);
        if (r) reviews[pid] = r;
      }
    }
    return { ...o, reviews };
  });
}

// Places an order. The checks, pricing and transaction live in lib/shop/orderCore.ts (shared with the subscription cron).
// Only cash on delivery is offered until online payment is connected; online orders need RAZORPAY_KEY_ID and secret.
export async function POST(req: NextRequest) {
  // The shared ip limit and the sign-in check do not depend on each other: run them together (a refused ip still wins).
  const [ipLimited, customer] = await Promise.all([
    limitByIpShared(req, "orders-post", 300, 60 * 60 * 1000, "Too many orders in a short time. Try again later."),
    customerFrom(req),
  ]);
  if (ipLimited) return ipLimited;
  if (!customer) return json({ ok: false, error: "Sign in again to place your order." }, 401);
  const phoneGate = requirePhoneAccount(customer);
  if (phoneGate) return phoneGate;
  // Idempotency-Key (sent by the native app): the same key from the same customer within 24 hours returns the order it
  // first created, before the per-customer limits, so a retried request is never counted as a new order. A missing or
  // malformed key is ignored. Replays still count against the per-IP limit above and a short per-customer limit.
  const idemKey = parseIdempotencyKey(req.headers.get("idempotency-key"));
  const idemDocId = idemKey ? idempotencyDocId(customer.uid, idemKey) : null;
  if (idemDocId) {
    const replayLimited = limitByUser(customer.uid, "orders-post-replay", 30);
    if (replayLimited) return replayLimited;
  }
  // The replay lookup and the maintenance switch are only reads: ask for both at once. A replay still wins, and counts
  // against no per-customer limit below.
  const [replay, paused] = await timed("order placing: replay and maintenance", () => Promise.all([
    idemDocId ? idempotentReplay(db(), customer.uid, idemDocId) : Promise.resolve(null),
    // Maintenance mode (saved by the admin console): no new orders while it is on.
    maintenanceRefusal(db()),
  ]));
  if (replay) return json(replay);
  if (paused) return json(paused.body, paused.status);
  // Customer limits: at most 10 order attempts a day, and at most 3 in any 10 minutes (a burst guard). The two counters and
  // the affiliate lookup (a read from the signed cookie; a failure never blocks the order) are independent: run them together.
  const [userBurst, userDaily, affiliateCode] = await timed("order placing: limits and affiliate", () => Promise.all([
    limitByUserShared(customer.uid, "orders-post-burst", 3, 10 * 60 * 1000, "You are placing orders too quickly. Wait a few minutes and try again."),
    limitByUserShared(customer.uid, "orders-post-daily", 10, 24 * 60 * 60 * 1000, "You have reached 10 orders for today. Try again tomorrow."),
    affiliateCodeForOrder(firestoreRepo(db()), { uid: customer.uid, cookie: req.cookies.get(AFFILIATE_CONFIG.cookies.attribution)?.value, secret: process.env.AFFILIATE_COOKIE_SECRET, now: Date.now() }).catch(() => null),
  ]));
  if (userBurst) return userBurst;
  if (userDaily) return userDaily;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ ok: false, code: "VALIDATION", error: "Invalid request." }, 400);
  const parsed = parseOrderRequest(body, { onlineAvailable: razorpayConfigured() });
  if (!parsed.ok) return json({ ok: false, code: "VALIDATION", error: parsed.error }, parsed.status);

  const online = parsed.value.paymentMethod === "ONLINE";
  const result = await timed("order placing: core", () => placeOrderCore(db(), {
    uid: customer.uid,
    phone: customer.phone,
    deviceId: deviceIdOf(req.headers),
    ...parsed.value,
    affiliateCode,
    idempotencyDocId: idemDocId,
    source: clientSourceOf(req.headers),
    showsFees: clientShowsFees(req.headers),
    showsPromise: clientShowsPromise(req.headers),
    freeDeliveryAbove: freeAboveShownBy(req.headers),
    billShown: billShownBy(req.headers),
    defer: deferAfterResponse,
    startPayment: online ? (amount, orderId) => createRazorpayOrder(amount, orderId) : undefined,
  }));
  // The app reads `code` (orderCore's OrderFailure) to decide what to show; `error` is the customer message.
  if (!result.ok) return json({ ok: false, code: result.code, error: result.error, ...(result.unavailableProductIds ? { unavailableProductIds: result.unavailableProductIds } : {}), ...(result.promise ? { promise: result.promise } : {}) }, result.status);
  invalidateOrdersCache(customer.uid);
  return json(result.body);
}

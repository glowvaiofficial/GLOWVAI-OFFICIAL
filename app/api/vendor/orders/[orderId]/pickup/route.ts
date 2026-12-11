import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { isMine, isStaffCancelled } from "@/lib/vendor/orders";
import { PICKUP_CODE_RE, PICKUP_MAX_ATTEMPTS, checkPickupCode, codeIssuedForThisStore, newPickupCode, pickupCodeFields } from "@/lib/vendor/pickup";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { ORDER_ID_RE } from "@/lib/vendor/validation";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

const notFound = () => new VendorError("NOT_FOUND", 404, "We could not find that order.");

// The pickup code for my READY_FOR_PICKUP order (issued here if the order became ready before codes existed).
export const GET = vendorRoute<{ orderId: string }>({ route: "pickup-get", ip: perMinute(600), user: perMinute(30) }, async ({ me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw notFound();
  if (!operatorOf(await loadVendor(me.uid)).approved) throw new VendorError("NOT_APPROVED", 403);
  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const codeRef = store.collection("vendors").doc(me.uid).collection("pickupCodes").doc(orderId);
  return store.runTransaction(async (tx) => {
    const [snap, codeSnap] = await tx.getAll(ref, codeRef);
    const order = snap.exists ? (snap.data() as Doc) : null;
    if (!order || !isMine(order, me.uid)) throw notFound();
    const p = (order.pickup ?? {}) as Doc;
    const verifiedAt = typeof p.verifiedAt === "number" ? p.verifiedAt : null;
    if (verifiedAt || order.status !== "READY_FOR_PICKUP") return { orderId, status: String(order.status), code: null, verifiedAt };
    let code = codeSnap.exists ? String((codeSnap.data() as Doc).code ?? "") : "";
    // A code is (re)issued when none exists, or when the one on the order was made for another store.
    if (!PICKUP_CODE_RE.test(code) || !codeIssuedForThisStore(order)) {
      const now = Date.now();
      code = newPickupCode();
      tx.set(codeRef, { code, issuedAt: now });
      tx.update(ref, pickupCodeFields(orderId, code, me.uid, now));
    }
    return { orderId, status: String(order.status), code, verifiedAt: null };
  });
});

// Confirms a handover: the vendor types the code the delivery partner shows. A wrong code is counted; after the limit the
// order locks (staff can reissue). Records pickup.verifiedAt; the order status itself stays with the delivery flow.
export const POST = vendorRoute<{ orderId: string }>({ route: "pickup-post", ip: perMinute(20), user: perMinute(10) }, async ({ req, me, params }) => {
  const orderId = String(params.orderId ?? "");
  if (!ORDER_ID_RE.test(orderId)) throw notFound();
  const body = (await readJson(req)) as Doc | null;
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!PICKUP_CODE_RE.test(code)) throw invalid("Enter the 6-digit pickup code.", { field: "code" });
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved || vendor.suspended) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const ref = store.collection("orders").doc(orderId);
  const ovRef = store.collection("admin_orders").doc(orderId);
  const out = await store.runTransaction(async (tx) => {
    const [snap, ovSnap] = await tx.getAll(ref, ovRef);
    const order = snap.exists ? (snap.data() as Doc) : null;
    if (!order || !isMine(order, me.uid)) throw notFound();
    const overlay = ovSnap.exists ? (ovSnap.data() as Doc) : null;
    const check = checkPickupCode(isStaffCancelled(overlay) ? { ...order, status: "CANCELLED" } : order, orderId, code);
    const now = Date.now();
    if (check.kind === "refuse") throw new VendorError(check.code, 409, check.code === "INVALID_STATE" ? "Mark the order ready for pickup first." : undefined);
    if (check.kind === "already") return { kind: "ok" as const };
    if (check.kind === "locked") return { kind: "locked" as const };
    if (check.kind === "wrong") {
      tx.update(ref, { "pickup.attempts": check.attempts });
      return { kind: "wrong" as const, left: Math.max(0, PICKUP_MAX_ATTEMPTS - check.attempts) };
    }
    tx.update(ref, {
      "pickup.verifiedAt": now,
      "pickup.verifiedBy": "vendor",
      updatedAt: now,
      events: [...(Array.isArray(order.events) ? order.events : []), { at: now, actor: `Vendor ${vendor.storeName}`, event: "Handed to delivery partner (pickup code confirmed)" }],
    });
    return { kind: "ok" as const };
  });
  if (out.kind === "wrong") throw new VendorError("INVALID_INPUT", 400, `That code does not match. ${out.left} tries left.`, { field: "code" });
  if (out.kind === "locked") throw new VendorError("RATE_LIMITED", 429, "Too many wrong codes. Ask GlowVai support to reissue the pickup code.");
  return { orderId, verified: true };
});

export const OPTIONS = preflight;

import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { inventoryCol, loadVendor, operatorOf } from "@/lib/vendor/store";
import { mayManageStore } from "@/lib/vendor/state";
import { ChangeRefused, ownNewest, parseChangeRequest, submitChangeRequest, toChangeView } from "@/lib/catalog/changeRequest";
import { lineKey } from "@/lib/catalog/service";

export const dynamic = "force-dynamic";

const COL = "catalogChangeRequests";

// My own change requests, newest first (max 50). The query is filtered by the token's uid, so no other store's request is read.
export const GET = vendorRoute({ route: "catalog-change-get", ip: perMinute(600), user: perMinute(30) }, async ({ me }) => {
  const snap = await db().collection(COL).where("vendorId", "==", me.uid).limit(200).get();
  return { requests: ownNewest(me.uid, snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))) };
});

// Asks the GlowVai team to correct a shared catalogue product. The vendor id is the token's uid, never the body.
// Writes only catalogChangeRequests/{id} and the vendor's own per-day counter; never a product.
export const POST = vendorRoute({ route: "catalog-change-post", ip: perMinute(10), user: perMinute(10), shared: true }, async ({ req, me }) => {
  const parsed = parseChangeRequest(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const input = parsed.value;
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!mayManageStore(vendor)) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const now = Date.now();
  const ref = store.collection(COL).doc();
  const dayCol = store.collection("vendors").doc(me.uid).collection("catalogChangeDays");
  try {
    const doc = await store.runTransaction(async (tx) => {
      let written: Record<string, unknown> | null = null;
      const counts: { key: string; n: number }[] = [];
      // Reads must all happen before writes in a Firestore transaction, so writes are collected and applied after.
      const result = await submitChangeRequest(
        {
          readProduct: async (id) => {
            const s = await tx.get(store.collection("products").doc(id));
            return s.exists ? (s.data() as Record<string, unknown>) : null;
          },
          stocksProduct: async (productId, variantId) => {
            const exact = await tx.get(inventoryCol(me.uid).doc(lineKey(productId, variantId)));
            if (exact.exists) return true;
            if (variantId) return false;
            const any = await tx.get(inventoryCol(me.uid).where("productId", "==", productId).limit(1));
            return !any.empty;
          },
          readDayCount: async (dayKey) => Number((await tx.get(dayCol.doc(dayKey))).get("count")) || 0,
          hasOpen: async (productId, field) => {
            const q = await tx.get(store.collection(COL).where("vendorId", "==", me.uid).where("productId", "==", productId).where("field", "==", field).where("status", "==", "PENDING").limit(1));
            return !q.empty;
          },
          writeRequest: (d) => { written = d; },
          writeDayCount: (key, n) => counts.push({ key, n }),
        },
        me.uid,
        input,
        now,
      );
      if (written) tx.create(ref, written);
      for (const c of counts) tx.set(dayCol.doc(c.key), { count: c.n, updatedAt: now }, { merge: true });
      return result;
    });
    return { request: toChangeView(ref.id, doc) };
  } catch (err) {
    if (err instanceof ChangeRefused) {
      if (err.code === "NOT_FOUND") throw new VendorError("NOT_FOUND", 404);
      if (err.code === "PRODUCT_NOT_PUBLISHED") throw new VendorError("PRODUCT_NOT_PUBLISHED", 409);
      if (err.code === "NOT_STOCKED") throw new VendorError("NOT_STOCKED", 403);
      if (err.code === "DAILY_LIMIT") throw new VendorError("DAILY_LIMIT", 429);
      throw new VendorError("ALREADY_OPEN", 409);
    }
    throw err;
  }
});

export const OPTIONS = preflight;

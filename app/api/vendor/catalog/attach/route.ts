import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { inventoryCol, loadVendor, operatorOf } from "@/lib/vendor/store";
import { mayManageStore } from "@/lib/vendor/state";
import { AttachRefused, attachInTransaction, parseAttach } from "@/lib/catalog/service";

export const dynamic = "force-dynamic";

// Adds an existing catalogue product to MY inventory (or updates my stock line for it). The vendor id is the token's uid,
// never the body. Writes only vendors/{me}/vendorInventory/{productId[::variantId]}: no product write, no price, no other store.
export const POST = vendorRoute({ route: "catalog-attach", ip: perMinute(30), user: perMinute(20), shared: true }, async ({ req, me }) => {
  const parsed = parseAttach(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!mayManageStore(vendor)) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const input = parsed.value;
  const now = Date.now();
  try {
    const saved = await store.runTransaction(async (tx) => {
      const lines: { key: string; patch: Record<string, unknown> }[] = [];
      const productRef = store.collection("products").doc(input.productId);
      const result = await attachInTransaction(
        {
          readProduct: async (id) => {
            if (id !== input.productId) return null;
            const s = await tx.get(productRef);
            return s.exists ? (s.data() as Record<string, unknown>) : null;
          },
          readLine: async (key) => {
            const s = await tx.get(inventoryCol(me.uid).doc(key));
            return s.exists ? (s.data() as Record<string, unknown>) : null;
          },
          writeLine: (key, patch) => lines.push({ key, patch }),
        },
        input,
        now,
      );
      for (const l of lines) tx.set(inventoryCol(me.uid).doc(l.key), l.patch, { merge: true });
      return result;
    });
    return { item: { productId: input.productId, variantId: input.variantId, stock: saved.stock, isAvailable: saved.isAvailable, updatedAt: now } };
  } catch (err) {
    if (err instanceof AttachRefused) {
      if (err.code === "PRODUCT_NOT_PUBLISHED") throw new VendorError("PRODUCT_NOT_PUBLISHED", 409);
      throw invalid(err.message, { field: "variantId" });
    }
    throw err;
  }
});

export const OPTIONS = preflight;

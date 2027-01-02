import { db } from "@/lib/shop/server";
import { touchLive } from "@/lib/shop/live";
import { readProductVariants, type Variant } from "@/lib/shop/variants";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { inventoryCol, loadVendor, operatorOf } from "@/lib/vendor/store";
import { mayManageStore } from "@/lib/vendor/state";
import { inventoryKey, parseInventory, stockToSave, variantLineProblem } from "@/lib/vendor/validation";
import { isLiveStatus } from "@/lib/catalog/liveStatus";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

const LIST_LIMIT = 500;

interface InventoryItem {
  productId: string;
  /** null for the product's own line; the option id for a per-option line. */
  variantId: string | null;
  stock: number;
  isAvailable: boolean;
  batchNo?: string;
  expiryDate?: string;
  updatedAt: number;
  lastRestockedAt: number;
}

/** A product option as the GlowVai catalogue holds it. Read-only for the vendor: only stock and availability are the store's. */
export interface VariantView {
  id: string;
  label: string;
  price: number;
  mrp: number;
  stock: number | null;
  isAvailable: boolean;
  sku?: string;
}

const toVariantView = (v: Variant): VariantView => ({
  id: v.id,
  label: v.label,
  price: v.price,
  mrp: v.mrp,
  stock: v.stock,
  isAvailable: v.isAvailable,
  ...(v.sku ? { sku: v.sku } : {}),
});

function toItem(id: string, d: Doc): InventoryItem {
  const item: InventoryItem = {
    productId: String(d.productId ?? id),
    variantId: typeof d.variantId === "string" && d.variantId ? d.variantId : null,
    stock: Math.max(0, Math.floor(Number(d.stock) || 0)),
    isAvailable: d.isAvailable === true,
    updatedAt: Number(d.updatedAt) || 0,
    lastRestockedAt: Number(d.lastRestockedAt) || 0,
  };
  if (typeof d.batchNo === "string" && d.batchNo) item.batchNo = d.batchNo;
  if (typeof d.expiryDate === "string" && d.expiryDate) item.expiryDate = d.expiryDate;
  return item;
}

// An approved store (active or paused) manages its stock; suspended or unapproved stores cannot.
async function requireApproved(uid: string) {
  const vendor = operatorOf(await loadVendor(uid));
  if (!mayManageStore(vendor)) throw new VendorError("NOT_APPROVED", 403);
  return vendor;
}

// My stock lines. With ?variants=1 also the options of each listed product (read-only, from the catalogue): one extra
// read per listed product, so the app asks for it only on the stock screen.
export const GET = vendorRoute({ route: "inventory-get", ip: perMinute(600), user: perMinute(30) }, async ({ req, me }) => {
  await requireApproved(me.uid);
  const snap = await inventoryCol(me.uid).limit(LIST_LIMIT).get();
  const items = snap.docs.map((d) => toItem(d.id, d.data() as Doc));
  if (req.nextUrl.searchParams.get("variants") !== "1") return { items };

  const productIds = [...new Set(items.map((i) => i.productId))];
  const variants: Record<string, VariantView[]> = {};
  if (productIds.length) {
    const store = db();
    const snaps = await store.getAll(...productIds.map((id) => store.collection("products").doc(id)));
    for (const s of snaps) {
      if (!s.exists) continue;
      const read = readProductVariants(s.get("variants"));
      if (read.ok && read.variants) variants[s.id] = read.variants.map(toVariantView);
    }
  }
  return { items, variants };
});

// Saves stock for 1-100 lines. A product line needs a published product; a per-option line (variantId) needs an option
// the product really has. Prices are set only by GlowVai's admin: any price sent here is ignored.
export const PUT = vendorRoute({ route: "inventory-put", ip: perMinute(30), user: perMinute(20) }, async ({ req, me }) => {
  const parsed = parseInventory(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  await requireApproved(me.uid);

  const store = db();
  const items = parsed.value;
  const productRefs = items.map((it) => store.collection("products").doc(it.productId));
  const lineRefs = items.map((it) => inventoryCol(me.uid).doc(inventoryKey(it.productId, it.variantId)));
  const products = await store.getAll(...productRefs);

  const notPublished = items.filter((_, i) => !products[i].exists || !isLiveStatus(products[i].get("status"))).map((it) => it.productId);
  if (notPublished.length) throw new VendorError("PRODUCT_NOT_PUBLISHED", 409, undefined, { productIds: notPublished });

  items.forEach((it, i) => {
    if (it.variantId === undefined) return;
    const read = readProductVariants(products[i].get("variants"));
    if (!read.ok) throw invalid("This product's options are not set up yet, so its stock cannot be set per option.", { field: "items.variantId", productId: it.productId });
    const problem = variantLineProblem(read.variants, it.variantId);
    if (problem) throw invalid(problem, { field: "items.variantId", productId: it.productId });
  });

  const now = Date.now();
  // My current lines are read in the transaction that writes them, so an order taking or returning units at the same moment
  // is never overwritten.
  const saved = await store.runTransaction(async (tx) => {
    const lines = await tx.getAll(...lineRefs);
    const moved = items.filter((it, i) => stockToSave(it, Number(lines[i].get("stock")) || 0) === null).map((it) => it.productId);
    if (moved.length) throw new VendorError("STOCK_CHANGED", 409, undefined, { productIds: moved });
    return items.map((it, i): InventoryItem => {
      const prev = lines[i].exists ? (lines[i].data() as Doc) : null;
      const prevStock = Number(prev?.stock) || 0;
      const stock = stockToSave(it, prevStock) ?? it.stock;
      const prevRestock = Number(prev?.lastRestockedAt) || 0;
      const doc: InventoryItem & Doc = {
        productId: it.productId,
        variantId: it.variantId ?? null,
        stock,
        isAvailable: it.isAvailable,
        updatedAt: now,
        lastRestockedAt: !prev || stock > prevStock || !prevRestock ? now : prevRestock,
      };
      // Batch and expiry: keep what is stored unless this save sends them (an empty value clears).
      const batchNo = it.batchNo !== undefined ? it.batchNo : typeof prev?.batchNo === "string" ? prev.batchNo : "";
      const expiryDate = it.expiryDate !== undefined ? it.expiryDate : typeof prev?.expiryDate === "string" ? prev.expiryDate : "";
      if (batchNo) doc.batchNo = batchNo;
      if (expiryDate) doc.expiryDate = expiryDate;
      tx.set(lineRefs[i], doc);
      return doc;
    });
  });
  await touchLive(store, "stockAt");
  return { items: saved };
});

export const OPTIONS = preflight;

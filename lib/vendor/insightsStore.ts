// Bounded Firestore reads for the insight routes (this store's own orders and inventory, plus catalogue names and
// categories and the admin offers). Cached per instance for 2 minutes so polling does not spend the shared quota. Reads only.
import { db } from "@/lib/shop/server";
import { inventoryCol } from "./store";
import { INSIGHT_CACHE_MS, INSIGHT_INVENTORY_LIMIT, INSIGHT_ORDER_LIMIT, inventoryRow, salesWindow, type InventoryRow, type SalesWindow } from "./insights";

type Doc = Record<string, unknown>;
const cache = new Map<string, { at: number; value: { window: SalesWindow; inventory: InventoryRow[] } }>();

export async function loadSalesAndStock(uid: string): Promise<{ window: SalesWindow; inventory: InventoryRow[] }> {
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < INSIGHT_CACHE_MS) return hit.value;
  const [orders, inv] = await Promise.all([
    db().collection("orders").where("vendorUid", "==", uid).where("status", "==", "DELIVERED").limit(INSIGHT_ORDER_LIMIT).get(),
    inventoryCol(uid).limit(INSIGHT_INVENTORY_LIMIT).get(),
  ]);
  const docs = orders.docs.map((d) => ({ ...(d.data() as Doc), orderId: d.id }));
  const value = {
    window: salesWindow(docs, { uid, now: Date.now(), rawCount: docs.length }),
    inventory: inv.docs.map((d) => inventoryRow(d.id, d.data() as Doc)),
  };
  cache.delete(uid);
  cache.set(uid, { at: Date.now(), value });
  while (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
}

/** Catalogue name and category for these product ids (one batched read). Missing products are left out. */
export async function loadProducts(ids: string[]): Promise<Map<string, { name: string; category: string }>> {
  const out = new Map<string, { name: string; category: string }>();
  if (!ids.length) return out;
  const store = db();
  const snaps = await store.getAll(...ids.map((id) => store.collection("products").doc(id)));
  for (const s of snaps) {
    if (!s.exists) continue;
    const d = s.data() as Doc;
    const name = typeof d.name === "string" && d.name ? d.name : typeof d.title === "string" ? d.title : "";
    out.set(s.id, { name: name || s.id, category: typeof d.category === "string" ? d.category : "" });
  }
  return out;
}

/** Offers the admin has switched on (the same "offers" collection checkout reads). Validated and filtered by the caller. */
export async function loadEnabledOffers(): Promise<{ id: string; data: unknown }[]> {
  const snap = await db().collection("offers").where("enabled", "==", true).limit(200).get();
  return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
}

/** Only this store's inventory rows (no orders), for the offers route. */
export async function loadInventory(uid: string): Promise<InventoryRow[]> {
  const inv = await inventoryCol(uid).limit(INSIGHT_INVENTORY_LIMIT).get();
  return inv.docs.map((d) => inventoryRow(d.id, d.data() as Doc));
}

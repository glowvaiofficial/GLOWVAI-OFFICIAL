import { db } from "@/lib/shop/server";
import { missingStock, neededStock, type StockLine } from "./orders";
import { inventoryCol } from "./store";

type Doc = Record<string, unknown>;

/**
 * Keeps only the orders this store can fully supply from its own shelf. A store that has none (or not enough) of an item
 * must not be offered the order: it could not accept it anyway. One batched read for all the orders. If the stock cannot be
 * read, nothing is filtered out (the accept step still checks).
 */
export async function ordersWithStock<T>(uid: string, rows: { order: Doc; item: T }[]): Promise<T[]> {
  if (rows.length === 0) return [];
  try {
    const keys = [...new Set(rows.flatMap((r) => [...neededStock(r.order).keys()]))];
    if (keys.length === 0) return rows.map((r) => r.item);
    const snaps = await db().getAll(...keys.map((k) => inventoryCol(uid).doc(k)));
    const lines: StockLine[] = snaps.map((s) => {
      const d = (s.data() ?? {}) as Doc;
      return { productId: s.id, exists: s.exists, stock: Number(d.stock) || 0, isAvailable: d.isAvailable === true };
    });
    return rows.filter((r) => missingStock(r.order, lines).length === 0).map((r) => r.item);
  } catch {
    return rows.map((r) => r.item);
  }
}

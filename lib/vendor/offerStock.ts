import { db } from "@/lib/shop/server";
import type { StockLine } from "./orders";
import { splitByStock as split, type MissingLine } from "./stockSplit";
import { inventoryCol } from "./store";

type Doc = Record<string, unknown>;
export type { MissingLine };

export async function readInventoryLines(uid: string, keys: string[]): Promise<StockLine[]> {
  const snaps = await db().getAll(...keys.map((k) => inventoryCol(uid).doc(k)));
  return snaps.map((s) => {
    const d = (s.data() ?? {}) as Doc;
    return { productId: s.id, exists: s.exists, stock: Number(d.stock) || 0, isAvailable: d.isAvailable === true };
  });
}

/** The live version: reads this store's own shelf. See stockSplit.ts. */
export const splitByStock = <T>(uid: string, rows: { order: Doc; item: T }[]) => split(uid, rows, readInventoryLines);

/** Keeps only the orders this store can fully supply. */
export async function ordersWithStock<T>(uid: string, rows: { order: Doc; item: T }[]): Promise<T[]> {
  return (await splitByStock(uid, rows)).fillable;
}

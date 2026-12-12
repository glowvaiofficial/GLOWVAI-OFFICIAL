import { missingStock, neededStock, type StockLine } from "./orders";

type Doc = Record<string, unknown>;

export interface MissingLine { title: string; need: number; have: number }

/**
 * Splits orders into the ones a store can fully supply from its own shelf and the ones it cannot (with what is missing).
 * A store that has none (or not enough) of an item must not be offered the order: it could not accept it anyway, but it
 * must be told, or it never learns why an order did not arrive. `readLines` reads the shelf for the needed stock keys in one
 * batch. If the shelf cannot be read, everything counts as fillable (the accept step still checks). Pure apart from `readLines`.
 */
export async function splitByStock<T>(
  uid: string,
  rows: { order: Doc; item: T }[],
  readLines: (uid: string, keys: string[]) => Promise<StockLine[]>,
): Promise<{ fillable: T[]; blocked: { item: T; missing: MissingLine[] }[] }> {
  if (rows.length === 0) return { fillable: [], blocked: [] };
  try {
    const keys = [...new Set(rows.flatMap((r) => [...neededStock(r.order).keys()]))];
    if (keys.length === 0) return { fillable: rows.map((r) => r.item), blocked: [] };
    const lines = await readLines(uid, keys);
    const fillable: T[] = [];
    const blocked: { item: T; missing: MissingLine[] }[] = [];
    for (const r of rows) {
      const missing = missingStock(r.order, lines);
      if (missing.length === 0) fillable.push(r.item);
      else blocked.push({ item: r.item, missing: missing.map((m) => ({ title: m.title, need: m.need, have: m.have })) });
    }
    return { fillable, blocked };
  } catch {
    return { fillable: rows.map((r) => r.item), blocked: [] };
  }
}

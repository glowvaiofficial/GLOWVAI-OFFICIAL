// Documents that almost never change (a rider's name, a store's address), kept in this server's memory for five minutes.
// Live tracking is asked every few seconds while an order is out: without this, half of its database reads fetched the
// same rider and store again and again. Never use it for an order, a status, a location, a price or a permission.
import "server-only";
import type { Doc } from "./orderState";

export const SLOW_DOC_TTL_MS = 5 * 60_000;
const MAX = 500;

type Read = (collection: string, id: string) => Promise<Doc | null>;

export function slowDocs(read: Read) {
  const kept = new Map<string, { at: number; doc: Doc }>();
  return async (collection: string, id: string, now: number): Promise<Doc | null> => {
    const key = `${collection}/${id}`;
    const hit = kept.get(key);
    if (hit && now - hit.at < SLOW_DOC_TTL_MS) return hit.doc;
    const doc = await read(collection, id);
    // A missing document is not kept: it may be written a second later.
    if (!doc) return null;
    if (kept.size >= MAX) kept.delete(kept.keys().next().value as string);
    kept.delete(key);
    kept.set(key, { at: now, doc });
    return doc;
  };
}

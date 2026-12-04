// Short per-customer cache for the order list answer. It absorbs repeated refresh taps and screens opened in a row.
// Per server instance and 5 seconds only, so a status change shows within one refresh; an order write drops the
// customer's entries at once. Bounded in size. The cached value is the finished answer body (never shared across users).

export const ORDERS_CACHE_TTL_MS = 5_000;
const MAX_ENTRIES = 400;

interface Entry { at: number; uid: string; body: unknown }
const entries = new Map<string, Entry>();

export function ordersCacheKey(uid: string, filter: string, limit: number, cursor: string | null): string {
  return `${uid}|${filter}|${limit}|${cursor ?? ""}`;
}

export function readOrdersCache(key: string, now = Date.now()): unknown | null {
  const hit = entries.get(key);
  if (!hit) return null;
  if (now - hit.at >= ORDERS_CACHE_TTL_MS) {
    entries.delete(key);
    return null;
  }
  return hit.body;
}

export function writeOrdersCache(key: string, uid: string, body: unknown, now = Date.now()): void {
  if (entries.size >= MAX_ENTRIES) {
    for (const [k, v] of entries) if (now - v.at >= ORDERS_CACHE_TTL_MS) entries.delete(k);
    if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
  }
  entries.set(key, { at: now, uid, body });
}

// Call after any write that changes a customer's orders (placing, cancelling, paying).
export function invalidateOrdersCache(uid: string): void {
  for (const [k, v] of entries) if (v.uid === uid) entries.delete(k);
}

export function clearOrdersCacheForTests(): void {
  entries.clear();
}

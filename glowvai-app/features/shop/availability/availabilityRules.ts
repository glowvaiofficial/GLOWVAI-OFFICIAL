// Pure rules for "can this product reach the customer's pincode?". The same rules and wording as the customer app
// (src/features/availability/availabilityRules.ts there).
//
// Fail-open: on any error, timeout, unreadable answer or `degraded: true` every product counts as available. Only a
// definite "no" from POST /api/shop/catalog/availability changes a card, and the order route stays the real gate.

export const MAX_IDS_PER_CALL = 40;
/** The endpoint refuses bodies over 4096 bytes, so ids that are very long go out in smaller groups. */
export const MAX_CHARS_PER_CALL = 3600;
export const CACHE_TTL_MS = 60_000;
/** A fail-open answer is remembered only briefly, so a recovered server is noticed soon. */
export const DEGRADED_TTL_MS = 10_000;

export type UnavailableReason = 'NO_STORE_NEARBY' | 'OUT_OF_STOCK';

export interface AvailabilityItem {
  available: boolean;
  reason: UnavailableReason | null;
}

export interface AvailabilityAnswer {
  items: Record<string, AvailabilityItem>;
  /** True when the endpoint did not answer definitively (error, timeout, degraded, unreadable). */
  degraded: boolean;
}

export interface AvailabilityEntry extends AvailabilityItem {
  /** True only when the endpoint answered for this id without degrading. */
  definitive: boolean;
  at: number;
}

export interface AvailabilityRequestItem {
  productId: string;
  variantId?: string | null;
}

export const FAIL_OPEN: AvailabilityAnswer = { items: {}, degraded: true };

/** The six-digit pincode, or null when the value is not a valid Indian pincode. */
export function normalizePincode(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const v = String(value).trim();
  return /^[1-9]\d{5}$/.test(v) ? v : null;
}

// The endpoint refuses a whole call when one id is malformed, so such an id is never sent (its card stays available).
export const isAskableId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,140}$/.test(id);

export function cacheKey(pincode: string, productId: string, variantId?: string | null): string {
  return `${pincode}|${productId}|${variantId ?? ''}`;
}

/** Splits rows into calls of at most 40 products. The endpoint takes one variant per product per call. */
export function chunkRequests(items: readonly AvailabilityRequestItem[]): AvailabilityRequestItem[][] {
  const chunks: { rows: AvailabilityRequestItem[]; products: Set<string>; chars: number }[] = [];
  const seen = new Set<string>();
  for (const { productId, variantId } of items) {
    const key = `${productId}|${variantId ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Quotes and comma per id; a chosen variant repeats the product id in `variantIds`.
    const chars = productId.length + 3 + (variantId ? productId.length + variantId.length + 6 : 0);
    let target = chunks.find((c) => c.rows.length < MAX_IDS_PER_CALL && c.chars + chars <= MAX_CHARS_PER_CALL && !c.products.has(productId));
    if (!target) {
      target = { rows: [], products: new Set(), chars: 0 };
      chunks.push(target);
    }
    target.rows.push({ productId, variantId: variantId ?? null });
    target.products.add(productId);
    target.chars += chars;
  }
  return chunks.map((c) => c.rows);
}

/** The JSON body for one call. `variantIds` lists only products that have a chosen variant. */
export function buildRequestBody(pincode: string, items: readonly AvailabilityRequestItem[]): { pincode: string; productIds: string[]; variantIds?: Record<string, string> } {
  const variantIds: Record<string, string> = {};
  for (const it of items) if (it.variantId) variantIds[it.productId] = it.variantId;
  return {
    pincode,
    productIds: items.map((it) => it.productId),
    ...(Object.keys(variantIds).length > 0 ? { variantIds } : {}),
  };
}

/** Reads the endpoint's JSON. Anything unexpected is a fail-open answer, never an error. */
export function parseAvailabilityResponse(data: unknown): AvailabilityAnswer {
  if (!data || typeof data !== 'object') return FAIL_OPEN;
  const raw = data as { items?: unknown; degraded?: unknown };
  if (raw.degraded === true || !raw.items || typeof raw.items !== 'object' || Array.isArray(raw.items)) return FAIL_OPEN;
  const items: Record<string, AvailabilityItem> = {};
  for (const [id, value] of Object.entries(raw.items as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const v = value as { available?: unknown; reason?: unknown };
    if (v.available === true) items[id] = { available: true, reason: null };
    else if (v.available === false) items[id] = { available: false, reason: v.reason === 'OUT_OF_STOCK' ? 'OUT_OF_STOCK' : 'NO_STORE_NEARBY' };
  }
  return { items, degraded: false };
}

/** One answer as cache entries for the asked rows. An id the answer skips counts as available, not definitive. */
export function entriesFromAnswer(requested: readonly AvailabilityRequestItem[], pincode: string, answer: AvailabilityAnswer, now: number): Map<string, AvailabilityEntry> {
  const out = new Map<string, AvailabilityEntry>();
  for (const it of requested) {
    const item = answer.degraded ? undefined : answer.items[it.productId];
    out.set(cacheKey(pincode, it.productId, it.variantId), item ? { ...item, definitive: true, at: now } : { available: true, reason: null, definitive: false, at: now });
  }
  return out;
}

export function isFresh(entry: AvailabilityEntry | undefined, now: number): boolean {
  if (!entry) return false;
  return now >= entry.at && now - entry.at < (entry.definitive ? CACHE_TTL_MS : DEGRADED_TTL_MS);
}

export const CARD_TAG = 'Unavailable near you';
export const NOTICE_NO_STORE = 'Not deliverable to your pincode yet';
export const NOTICE_OUT_OF_STOCK = 'Currently out of stock near you';
/** Short labels for a disabled full-size button; the sentence above goes in a notice. */
export const BUTTON_NO_STORE = 'Not deliverable here';
export const BUTTON_OUT_OF_STOCK = 'Out of stock nearby';

export type AvailabilityView =
  | { state: 'available'; definitive: boolean }
  | { state: 'unavailable'; reason: UnavailableReason; notice: string; tag: string; buttonLabel: string };

/** What to show for one product. No pincode, or no definite "no", means available. */
export function decideView(pincode: string | null, entry: AvailabilityEntry | undefined): AvailabilityView {
  if (!normalizePincode(pincode) || !entry) return { state: 'available', definitive: false };
  if (entry.available || !entry.definitive || !entry.reason) return { state: 'available', definitive: entry.definitive };
  const outOfStock = entry.reason === 'OUT_OF_STOCK';
  return {
    state: 'unavailable',
    reason: entry.reason,
    notice: outOfStock ? NOTICE_OUT_OF_STOCK : NOTICE_NO_STORE,
    tag: CARD_TAG,
    buttonLabel: outOfStock ? BUTTON_OUT_OF_STOCK : BUTTON_NO_STORE,
  };
}

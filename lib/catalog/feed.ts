// Catalogue feed for the customer app: ONE cached snapshot of the published products, served in small pages.
//
// Why: the app used to read every published product straight from Firestore on each cold start (N reads per open, ~6000
// once the catalogue is full). Now the app calls GET /api/shop/catalog/feed, and this module answers from memory.
//
//  - Snapshot: kept in memory per server instance (and cached by the CDN in front, see the route). It is rebuilt at most
//    once per REBUILD_MS, however much traffic there is. Concurrent requests share one rebuild (single flight).
//  - A rebuild is cheap: the first one (and one every FULL_REFRESH_MS) reads all published products; every other one
//    reads only the products whose updatedAt moved (a delta query), usually 0 to a few documents.
//  - Shared copy (SnapshotStore): the built snapshot is also saved once for all server instances. A new instance loads that
//    copy (a few documents) and applies the changes since, instead of reading the whole catalogue again. The copy is only a
//    saving: when it is missing, unreadable or too old, the instance does its own full read as before.
//  - Firestore errors never reach the app: the last good snapshot is served, and a failed rebuild is not retried for
//    RETRY_AFTER_ERROR_MS, so a database problem is not hammered. Only when there is no snapshot at all is there nothing
//    to serve (the route answers 503 and the app falls back to its own path).
//  - Pure module: no server-only imports, so it can be tested without a database. The Firestore reads are behind FeedSource.
import { createHash } from "node:crypto";
import { productMrp } from "../vendor/validation";

export const REBUILD_MS = 5 * 60_000;
export const FULL_REFRESH_MS = 6 * 60 * 60_000;
export const RETRY_AFTER_ERROR_MS = 30_000;
export const TOMBSTONE_MS = 7 * 24 * 60 * 60_000;
export const MAX_LIMIT = 200;
export const MAX_PAGE_BYTES = 256_000;
export const MAX_REMOVED = 1000;

/** One card's worth of a product: only what lists, rails and search results draw. */
export interface FeedRow {
  id: string;
  name: string;
  brand: string;
  price: number;
  mrp: number;
  discountPercent: number;
  size: string;
  category: string;
  subcategory: string;
  pics: string[];
  /** The first picture cut out of its background, with a white outline. Absent until one is made (scripts/cutouts). */
  cut?: string;
  v2: boolean;
  stock: number | null;
  createdAt: number | null;
  updatedAt: number;
  /** Sizes or packs with their own prices (the admin's `variants`, passed through as is): the app's add-to-cart needs them. Absent when none. */
  variants?: unknown[];
  /** Skin facts as stored on the product. Each is absent when the product has none. */
  concerns?: string[];
  keyActives?: string[];
  skinType?: string;
}

export type RawDoc = Record<string, unknown>;
export interface RawProduct { id: string; data: RawDoc }

/**
 * The Firestore side. `full` reads every published product; `delta` reads every product (any status) updated after `sinceMs`;
 * `unlisted` reads only the products that are NOT published and were updated after `sinceMs`.
 */
export interface FeedSource {
  full(): Promise<RawProduct[]>;
  delta(sinceMs: number): Promise<RawProduct[]>;
  unlisted(sinceMs: number): Promise<RawProduct[]>;
}

/** Where the built snapshot is shared between server instances (lib/catalog/feedStore.ts). Both calls may fail: that is never fatal. */
export interface SnapshotStore {
  load(): Promise<string | null>;
  save(text: string): Promise<void>;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

// A time in ms from a number, an ISO string or a Firestore Timestamp; null when absent or unreadable.
export function toMillis(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  if (typeof v === "string") {
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? ms : null;
  }
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") {
    const ms = (v as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

export const isPublished = (status: unknown): boolean => status === "PUBLISHED" || status === "PUBLISHED_V2";

function stockOf(d: RawDoc): number | null {
  for (const key of ["stock", "stockQuantity", "stockQty", "inventory", "quantityAvailable"]) {
    const v = d[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.floor(v);
  }
  return null;
}

const MAX_VARIANTS = 12;
const MAX_VARIANTS_JSON = 3000;
// Variants as the admin saved them, when they are a small plain array; otherwise left out (the app then reads the product itself).
function compactVariants(v: unknown): unknown[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || v.length > MAX_VARIANTS) return undefined;
  try {
    const plain = JSON.parse(JSON.stringify(v));
    return JSON.stringify(plain).length <= MAX_VARIANTS_JSON ? plain : undefined;
  } catch {
    return undefined;
  }
}

const MAX_FACTS = 12;
const MAX_FACT_LENGTH = 60; // longer is a sentence, not a tag: left out rather than cut

// A stored tag list (an array, or the admin form's comma / new-line text) as trimmed, unique, bounded strings.
function factList(v: unknown): string[] {
  const parts = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\n,]/) : [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const t = str(p);
    if (!t || t.length > MAX_FACT_LENGTH || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
    if (out.length >= MAX_FACTS) break;
  }
  return out;
}

// The product's tags (`attributes`, saved by the admin and vendor forms) win; the older text fields fill what they leave
// empty, as in lib/shop/recommend/rules.ts. The long `ingredients` text is never used here.
function skinFacts(d: RawDoc): Pick<FeedRow, "concerns" | "keyActives" | "skinType"> {
  const a = (d.attributes && typeof d.attributes === "object" ? d.attributes : {}) as RawDoc;
  const first = (...values: unknown[]) => values.map(factList).find((list) => list.length > 0) ?? [];
  const concerns = first(a.concerns, d.concerns);
  const keyActives = first(a.keyIngredients, a.ingredientTags, d.keyActives);
  const skinType = first(a.skinTypes, d.skinType).join(", ");
  return {
    ...(concerns.length ? { concerns } : {}),
    ...(keyActives.length ? { keyActives } : {}),
    ...(skinType ? { skinType } : {}),
  };
}

const CUT_HOST = "https://storage.googleapis.com/";
// Only a cut-out of the picture shown now: after a picture change the old one is no longer this product's.
function cutOf(d: RawDoc, firstPic: string): string | undefined {
  const c = (d.cutout && typeof d.cutout === "object" ? d.cutout : {}) as RawDoc;
  const url = str(c.url);
  return url.startsWith(CUT_HOST) && str(c.from) === firstPic ? url : undefined;
}

/** The card row of a product, or null when it cannot be listed (not published, no name, no price, no picture). */
export function toFeedRow(id: string, d: RawDoc): FeedRow | null {
  if (!isPublished(d.status)) return null;
  const price = Math.round(Number(d.brandPrice) || 0);
  const name = str(d.productName);
  if (!name || price <= 0) return null;
  const pics = (Array.isArray(d.pictures) ? d.pictures : [])
    .filter((p): p is string => typeof p === "string" && /^https?:\/\//i.test(p.trim()))
    .map((p) => p.trim())
    .slice(0, 2);
  if (pics.length === 0) return null;
  const discount = Math.min(95, Math.max(0, Number(d.brandDiscount) || 0));
  const createdAt = toMillis(d.createdAt ?? d.publishedAt);
  const variants = compactVariants(d.variants);
  const cut = cutOf(d, pics[0]);
  return {
    id,
    name,
    brand: str(d.brandName),
    price,
    // The stored MRP when it is known, so the app and the order take a discount off the same number.
    mrp: Math.max(price, productMrp(d)),
    discountPercent: discount,
    size: str(d.volume),
    category: str(d.category),
    subcategory: str(d.subcategory),
    pics,
    ...(cut ? { cut } : {}),
    v2: d.status === "PUBLISHED_V2",
    stock: stockOf(d),
    createdAt,
    updatedAt: toMillis(d.updatedAt) ?? createdAt ?? 0,
    ...(variants ? { variants } : {}),
    ...skinFacts(d),
  };
}

export interface Snapshot {
  rows: FeedRow[]; // sorted by id: a stable order, so an id is a stable cursor
  tombstones: Map<string, number>; // id -> when it stopped being listed (ms)
  builtAt: number;
  fullAt: number;
  maxUpdatedAt: number;
  version: string; // changes only when the content does: the ETag
  horizon: number; // a `since` older than this cannot be answered as a delta (removals were forgotten)
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function versionOf(rows: FeedRow[], tombstones: Map<string, number>): string {
  const h = createHash("sha1");
  for (const r of rows) {
    h.update(`${r.id}:${r.updatedAt}:${r.price}:${r.mrp}:${r.stock ?? ""}|`);
    // So a release that starts sending these never answers 304 to a copy saved without them.
    if (r.concerns || r.keyActives || r.skinType) h.update(JSON.stringify([r.concerns, r.keyActives, r.skinType]));
  }
  for (const [id, at] of tombstones) h.update(`x${id}:${at}|`);
  return h.digest("hex").slice(0, 16);
}

function assemble(rows: Map<string, FeedRow>, tombstones: Map<string, number>, now: number, fullAt: number, horizon: number): Snapshot {
  const list = [...rows.values()].sort(byId);
  for (const [id, at] of tombstones) if (now - at > TOMBSTONE_MS) tombstones.delete(id);
  let maxUpdatedAt = 0;
  for (const r of list) if (r.updatedAt > maxUpdatedAt) maxUpdatedAt = r.updatedAt;
  for (const at of tombstones.values()) if (at > maxUpdatedAt) maxUpdatedAt = at;
  return { rows: list, tombstones, builtAt: now, fullAt, maxUpdatedAt, version: versionOf(list, tombstones), horizon };
}

/**
 * A full rebuild: every published product. Products that were in the old snapshot and are gone become tombstones.
 * `recent` (first build only) is the products changed in the last TOMBSTONE_MS that are not published: the ones that are
 * not listed become tombstones too, so a freshly started instance can still answer a delta from a week ago.
 */
export function buildFull(raw: RawProduct[], previous: Snapshot | null, now: number, recent: RawProduct[] | null = null): Snapshot {
  const rows = new Map<string, FeedRow>();
  for (const p of raw) {
    const row = toFeedRow(p.id, p.data);
    if (row) rows.set(row.id, row);
  }
  const tombstones = new Map<string, number>(previous?.tombstones ?? []);
  for (const old of previous?.rows ?? []) if (!rows.has(old.id)) tombstones.set(old.id, now);
  for (const p of recent ?? []) if (!rows.has(p.id)) tombstones.set(p.id, toMillis(p.data.updatedAt) ?? now);
  for (const id of rows.keys()) tombstones.delete(id);
  return assemble(rows, tombstones, now, now, previous ? previous.horizon : recent ? now - TOMBSTONE_MS : now);
}

/** A delta rebuild: apply the products that changed since the last build. */
export function applyDelta(previous: Snapshot, raw: RawProduct[], now: number): Snapshot {
  const rows = new Map(previous.rows.map((r) => [r.id, r] as const));
  const tombstones = new Map(previous.tombstones);
  for (const p of raw) {
    const row = toFeedRow(p.id, p.data);
    if (row) {
      rows.set(row.id, row);
      tombstones.delete(row.id);
    } else if (rows.delete(p.id)) {
      tombstones.set(p.id, toMillis(p.data.updatedAt) ?? now);
    }
  }
  return assemble(rows, tombstones, now, previous.fullAt, previous.horizon);
}

/** Raise this whenever FeedRow or toFeedRow changes, so a new release never serves rows saved in the old shape. */
export const SNAPSHOT_FORMAT = 3;

export function snapshotToText(s: Snapshot): string {
  return JSON.stringify({ ...s, format: SNAPSHOT_FORMAT, tombstones: [...s.tombstones] });
}

/** A saved snapshot, or null when it is not one this release can use. */
export function snapshotFromText(text: string): Snapshot | null {
  try {
    const v = JSON.parse(text) as Omit<Snapshot, "tombstones"> & { format?: unknown; tombstones?: unknown };
    if (!v || v.format !== SNAPSHOT_FORMAT || !Array.isArray(v.rows) || v.rows.length === 0 || !Array.isArray(v.tombstones)) return null;
    if (![v.builtAt, v.fullAt, v.maxUpdatedAt, v.horizon].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    if (typeof v.version !== "string" || !v.rows.every((x) => x && typeof x.id === "string" && Array.isArray(x.pics))) return null;
    return { rows: v.rows, tombstones: new Map(v.tombstones as [string, number][]), builtAt: v.builtAt, fullAt: v.fullAt, maxUpdatedAt: v.maxUpdatedAt, version: v.version, horizon: v.horizon };
  } catch {
    return null;
  }
}

export interface FeedCacheOptions {
  source: FeedSource;
  store?: SnapshotStore;
  now?: () => number;
  rebuildMs?: number;
  fullRefreshMs?: number;
  log?: (message: string) => void;
}

export interface FeedCache {
  /** The current snapshot (rebuilt when stale, or when it was built before `notBefore`: a change was saved then). Null only when none was ever built and the rebuild failed. */
  get(notBefore?: number): Promise<Snapshot | null>;
  stats(): { rebuilds: number; fullReads: number; deltaReads: number; sharedLoads: number; failures: number };
  reset(): void;
}

export function createFeedCache(opts: FeedCacheOptions): FeedCache {
  const now = opts.now ?? Date.now;
  const rebuildMs = opts.rebuildMs ?? REBUILD_MS;
  const fullRefreshMs = opts.fullRefreshMs ?? FULL_REFRESH_MS;
  const log = opts.log ?? ((m: string) => console.warn(m));
  let snap: Snapshot | null = null;
  let inFlight: Promise<Snapshot | null> | null = null;
  let retryAt = 0;
  const counters = { rebuilds: 0, fullReads: 0, deltaReads: 0, sharedLoads: 0, failures: 0 };

  // The copy another instance saved, when it is still young enough to build on.
  async function loadShared(t: number): Promise<Snapshot | null> {
    if (!opts.store) return null;
    try {
      const text = await opts.store.load();
      const shared = text ? snapshotFromText(text) : null;
      if (!shared || t - shared.fullAt >= fullRefreshMs || shared.fullAt > t + 60_000) return null;
      counters.sharedLoads++;
      return shared;
    } catch (err) {
      log(`[catalog-feed] shared copy not read (${err instanceof Error ? err.name : "error"}); reading the catalogue instead`);
      return null;
    }
  }

  async function saveShared(s: Snapshot): Promise<void> {
    if (!opts.store) return;
    try {
      await opts.store.save(snapshotToText(s));
    } catch (err) {
      log(`[catalog-feed] shared copy not saved (${err instanceof Error ? err.name : "error"})`);
    }
  }

  async function rebuild(): Promise<Snapshot | null> {
    const t = now();
    try {
      let next: Snapshot;
      let base = snap && t - snap.fullAt < fullRefreshMs ? snap : null;
      if (!base) base = await loadShared(t);
      const full = !base;
      if (!base) {
        counters.fullReads++;
        // The first build also asks what changed in the last week (any status) so removals can be told to returning apps.
        // Only unpublished products are asked for: the published ones are all in the full read already.
        const recent = snap ? null : await opts.source.unlisted(t - TOMBSTONE_MS);
        next = buildFull(await opts.source.full(), snap, t, recent);
      } else {
        counters.deltaReads++;
        // Start a little before the newest change we hold: a write that landed just behind it is not missed.
        next = applyDelta(base, await opts.source.delta(Math.max(0, base.maxUpdatedAt - 1000)), t);
      }
      counters.rebuilds++;
      snap = next;
      if (full || next.version !== base?.version) await saveShared(next);
    } catch (err) {
      counters.failures++;
      retryAt = t + RETRY_AFTER_ERROR_MS;
      log(`[catalog-feed] rebuild failed (${err instanceof Error ? err.name : "error"}); serving the last good snapshot`);
    }
    return snap;
  }

  return {
    async get(notBefore = 0) {
      const t = now();
      if (snap && t - snap.builtAt < rebuildMs && snap.builtAt > notBefore) return snap;
      if (t < retryAt) return snap;
      // A rebuild that began before the change may have missed it: wait for it, then build once more.
      if (inFlight && notBefore > 0) {
        const got = await inFlight;
        if (got && got.builtAt > notBefore) return got;
      }
      if (!inFlight) inFlight = rebuild().finally(() => { inFlight = null; });
      return inFlight;
    },
    stats: () => ({ ...counters }),
    reset() { snap = null; inFlight = null; retryAt = 0; },
  };
}

// ---- Pages

export interface PageQuery {
  cursor?: string | null;
  limit?: number;
  since?: number | null;
  includeV2: boolean;
}

export interface FeedPage {
  items: FeedRow[];
  removed: string[];
  nextCursor: string | null;
  full: boolean; // true when this is a whole-catalogue answer (no `since`, or the `since` was too old for a delta)
  serverTime: number;
  version: string;
}

export const encodeCursor = (id: string): string => Buffer.from(id, "utf8").toString("base64url");

/** The id inside a cursor, or null when it is not one of ours. */
export function decodeCursor(cursor: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(cursor)) return null;
  const id = Buffer.from(cursor, "base64url").toString("utf8");
  return /^[A-Za-z0-9_-]{1,140}$/.test(id) ? id : null;
}

export const rowBytes = (r: FeedRow): number => JSON.stringify(r).length;

/** The `since` a delta can really use: null (answer with everything) when it is absent, older than the removals we remember, or too many removals to list. */
export function effectiveSince(snapshot: Snapshot, since: number | null | undefined): number | null {
  if (since == null || since < snapshot.horizon) return null;
  let removed = 0;
  for (const at of snapshot.tombstones.values()) if (at > since && ++removed > MAX_REMOVED) return null;
  return since;
}

/** One page of the snapshot. Rows come in id order after the cursor; the page stops at `limit` rows or MAX_PAGE_BYTES. */
export function pageOf(snapshot: Snapshot, q: PageQuery, nowMs: number): FeedPage {
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.floor(q.limit ?? MAX_LIMIT)));
  const afterId = q.cursor ? decodeCursor(q.cursor) : null;
  const since = effectiveSince(snapshot, q.since);
  const rows = snapshot.rows;
  const wanted = (r: FeedRow) => (q.includeV2 || !r.v2) && (since == null || r.updatedAt > since);
  // First row with id > afterId (rows are sorted by id): binary search.
  let lo = 0;
  let hi = rows.length;
  if (afterId) {
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid].id <= afterId) lo = mid + 1; else hi = mid;
    }
  }
  const items: FeedRow[] = [];
  let bytes = 0;
  let i = lo;
  for (; i < rows.length && items.length < limit; i++) {
    const r = rows[i];
    if (!wanted(r)) continue;
    const size = rowBytes(r);
    if (items.length > 0 && bytes + size > MAX_PAGE_BYTES) break;
    bytes += size;
    items.push(r);
  }
  let more = false;
  for (let j = i; j < rows.length; j++) {
    if (wanted(rows[j])) { more = true; break; }
  }
  const removed: string[] = [];
  if (since != null && !afterId) for (const [id, at] of snapshot.tombstones) if (at > since) removed.push(id);
  return {
    items,
    removed,
    nextCursor: more && items.length > 0 ? encodeCursor(items[items.length - 1].id) : null,
    full: since == null,
    serverTime: snapshot.maxUpdatedAt || nowMs,
    version: snapshot.version,
  };
}

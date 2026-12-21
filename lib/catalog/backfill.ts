// Backfill helper for existing products. NOT run by anything: an operator calls it once (dry run first) from a script.
// It only ADDS matchKey / brandKey (and a normalised barcode when one is stored); it never changes other fields, never
// sets approvalStatus (missing already means APPROVED), and skips products whose keys are already right.
import { catalogMatchKey, normalizeBarcode, normalizeBrand } from "./matchKey";
import { productLike } from "./findMatches";

export interface BackfillPatch { id: string; patch: { matchKey: string; brandKey: string; barcode?: string } }

/** Pure: which products need which keys. */
export function backfillPatches(products: { id: string; data: Record<string, unknown> }[]): BackfillPatch[] {
  const out: BackfillPatch[] = [];
  for (const { id, data } of products) {
    const p = productLike(id, data, 0);
    if (!p.brand || !p.name) continue;
    const matchKey = catalogMatchKey({ brand: p.brand, name: p.name, variant: p.variant, size: p.size });
    const brandKey = normalizeBrand(p.brand);
    const barcode = normalizeBarcode(p.barcode);
    const patch: BackfillPatch["patch"] = { matchKey, brandKey, ...(barcode && barcode !== data.barcode ? { barcode } : {}) };
    if (data.matchKey === matchKey && data.brandKey === brandKey && !patch.barcode) continue;
    out.push({ id, patch });
  }
  return out;
}

/** Minimal Firestore surface so this file does not import the server SDK. */
export interface BackfillStore {
  page(afterId: string | null, limit: number): Promise<{ id: string; data: Record<string, unknown> }[]>;
  merge(patches: BackfillPatch[]): Promise<void>;
}

/** Walks products in id order, `pageSize` at a time. `dryRun` (default true) counts without writing. */
export async function backfillCatalogKeys(store: BackfillStore, opts: { dryRun?: boolean; pageSize?: number; maxPages?: number } = {}): Promise<{ scanned: number; changed: number }> {
  const dryRun = opts.dryRun !== false;
  const pageSize = opts.pageSize ?? 200;
  let after: string | null = null;
  let scanned = 0;
  let changed = 0;
  for (let i = 0; i < (opts.maxPages ?? 50); i++) {
    const rows = await store.page(after, pageSize);
    if (!rows.length) break;
    const patches = backfillPatches(rows);
    scanned += rows.length;
    changed += patches.length;
    if (!dryRun && patches.length) await store.merge(patches);
    after = rows[rows.length - 1].id;
    if (rows.length < pageSize) break;
  }
  return { scanned, changed };
}

// FIND PRODUCT IMAGE: the source registry.
//
// README: every place a product picture suggestion can come from is an `ImageSource` registered here. Today there is exactly
// one, `glowvai-catalogue` (pictures of PUBLISHED, approved products already in the GlowVai catalogue). Nothing fetches from
// the open web and nothing is scraped. When the owner approves an external source (a brand's own site with written
// permission, or a licensed product-image API), add one more ImageSource to IMAGE_SOURCES below: no route change is needed.
// Each source must return only URLs it is licensed to show, and its results still pass through the product-request picture
// allow rule (lib/vendor/productRequests.ts pictureUrlAllowed) when a vendor submits them.
import { isAttachable } from "./types";
import { nameSimilarity, NAME_SIMILARITY_THRESHOLD } from "./findMatches";
import { effectiveSize, normalizeBrand, normalizeFields, normalizeVariant } from "./matchKey";
import { productLike } from "./findMatches";
import type { CatalogReader } from "./service";
import { pictureUrlAllowed } from "../vendor/productRequests";

export interface ImageQuery { brand: string; name: string; variant?: string; size?: string }
export interface ImageResult { id: string; url: string; source: string; productId: string; label: string }
export interface ImageSource {
  id: string;
  search(query: ImageQuery): Promise<ImageResult[]>;
}

export const MAX_IMAGE_RESULTS = 6;

/** Pictures of published catalogue products of the exact brand whose name matches and whose size/variant does not clearly differ. */
export function glowvaiCatalogueSource(reader: CatalogReader): ImageSource {
  return {
    id: "glowvai-catalogue",
    async search(q) {
      const brandKey = normalizeBrand(q.brand);
      if (!brandKey) return [];
      const want = normalizeFields({ brand: q.brand, name: q.name, variant: q.variant, size: q.size });
      const out: ImageResult[] = [];
      for (const row of await reader.byBrand(brandKey, q.brand.trim())) {
        if (!isAttachable(row.data)) continue;
        const p = productLike(row.id, row.data, 0);
        if (normalizeBrand(p.brand) !== brandKey) continue;
        if (nameSimilarity(q.name, p.name) < NAME_SIMILARITY_THRESHOLD) continue;
        const size = effectiveSize({ name: p.name, size: p.size });
        if (want.size && size && want.size !== size) continue;
        const variant = normalizeVariant(p.variant);
        if (want.variant && variant && want.variant !== variant) continue;
        const pictures = Array.isArray(row.data.pictures) ? row.data.pictures : [];
        for (const pic of pictures.slice(0, 3)) {
          if (typeof pic !== "string" || !pictureUrlAllowed(pic.trim())) continue;
          out.push({ id: `${row.id}:${out.length}`, url: pic.trim(), source: "glowvai-catalogue", productId: row.id, label: [p.brand, p.name, p.variant, p.size].filter(Boolean).join(" ").slice(0, 160) });
        }
      }
      return out;
    },
  };
}

/** Runs every source, de-duplicates by URL and returns at most MAX_IMAGE_RESULTS. A source that throws is skipped. */
export async function findImages(sources: ImageSource[], q: ImageQuery): Promise<ImageResult[]> {
  const seen = new Set<string>();
  const out: ImageResult[] = [];
  for (const s of sources) {
    let list: ImageResult[] = [];
    try { list = await s.search(q); } catch { continue; }
    for (const r of list) {
      if (seen.has(r.url)) continue;
      seen.add(r.url);
      out.push(r);
      if (out.length >= MAX_IMAGE_RESULTS) return out;
    }
  }
  return out;
}

// The admin stores homepage pictures (hero, banners) as base64 data addresses inside siteContent/homeLayout. Sent inside
// the layout JSON they made the reply ~100 KB, parsed on the main thread before the hero could show, and never cached on
// their own. The layout reply now carries a short address for each large picture, and /api/shop/layout-image/<id> serves
// the bytes with a long cache. The stored data is not changed. Small data addresses and normal URLs pass through untouched.
import { createHash } from "node:crypto";

// Only these picture types are ever served by the image route (never SVG: it can carry script).
const DATA_IMAGE = /^data:(image\/(?:webp|png|jpeg|gif|avif));base64,([A-Za-z0-9+/]+={0,2})$/;
// Below this size the data address stays inline: a separate request would cost more than it saves.
export const MIN_EXTERNAL_LENGTH = 4000;
export const LAYOUT_IMAGE_PATH = "/api/shop/layout-image/";
const ID = /^[0-9a-f]{20}$/;

export const isLayoutImageId = (id: string): boolean => ID.test(id);

export function layoutImageId(dataUri: string): string {
  return createHash("sha1").update(dataUri).digest("hex").slice(0, 20);
}

// A copy of `value` where every large image data address is replaced by its /api/shop/layout-image/<id> address.
export function externalizeImages<T>(value: T): T {
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === "string") return v.length >= MIN_EXTERNAL_LENGTH && DATA_IMAGE.test(v) ? LAYOUT_IMAGE_PATH + layoutImageId(v) : v;
    if (depth > 12 || v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = walk(x, depth + 1);
    return out;
  };
  return walk(value, 0) as T;
}

// The picture bytes behind an id, searched in a stored document (any depth). null when none matches.
export function findLayoutImage(doc: unknown, id: string): { type: string; bytes: Buffer } | null {
  if (!isLayoutImageId(id)) return null;
  const walk = (v: unknown, depth: number): { type: string; bytes: Buffer } | null => {
    if (typeof v === "string") {
      if (v.length < MIN_EXTERNAL_LENGTH || layoutImageId(v) !== id) return null;
      const m = DATA_IMAGE.exec(v);
      return m ? { type: m[1], bytes: Buffer.from(m[2], "base64") } : null;
    }
    if (depth > 12 || v === null || typeof v !== "object") return null;
    for (const x of Array.isArray(v) ? v : Object.values(v as Record<string, unknown>)) {
      const hit = walk(x, depth + 1);
      if (hit) return hit;
    }
    return null;
  };
  return walk(doc, 0);
}

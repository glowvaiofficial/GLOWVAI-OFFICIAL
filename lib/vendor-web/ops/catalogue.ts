// The GlowVai master catalogue, read-only. Same public source the vendor app reads: Firestore `products` where
// status PUBLISHED or PUBLISHED_V2, through the public REST API (the collection is public-readable, so no sign-in is needed).
// Used only to show names, brands, pictures and categories next to the stock lines. If it cannot be read, the
// screens fall back to product ids and say so.

import { LIVE_STATUSES } from "../../catalog/liveStatus";

export const CATALOGUE_CATEGORIES = ["Serums", "Moisturizers", "Suncare", "Cleansers", "Treatments"] as const;

export interface CatalogueProduct {
  id: string;
  brandName: string;
  productName: string;
  category: string;
  volume: string;
  price: number;
  picture: string;
}

type FsValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  arrayValue?: { values?: FsValue[] };
};

function decode(v: FsValue | undefined): unknown {
  if (!v) return undefined;
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.arrayValue) return (v.arrayValue.values ?? []).map(decode);
  return null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** One Firestore REST document into a catalogue product, or null when it has no name. */
export function toCatalogueProduct(name: string, fields: Record<string, FsValue>): CatalogueProduct | null {
  const f: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(fields)) f[k] = decode(val);
  const productName = text(f.productName);
  if (!productName) return null;
  const price = Number(f.brandPrice);
  const pictures = (Array.isArray(f.pictures) ? f.pictures : []).map(text).filter((u) => /^https:\/\//i.test(u));
  return {
    id: name.split("/").pop() || name,
    brandName: text(f.brandName),
    productName,
    category: text(f.category),
    volume: text(f.volume),
    price: Number.isFinite(price) && price > 0 ? price : 0,
    picture: pictures[0] ?? "",
  };
}

/** Case-insensitive match on name, brand, id or category. An empty query matches everything. */
export function matchesCatalogueSearch(p: Pick<CatalogueProduct, "id" | "productName" | "brandName" | "category">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [p.productName, p.brandName, p.id, p.category].some((s) => s.toLowerCase().includes(q));
}

let cache: { at: number; products: CatalogueProduct[] } | null = null;
const CACHE_MS = 5 * 60 * 1000;

/** Loads the published catalogue (cached for 5 minutes). Throws a plain Error when it cannot be read. */
export async function fetchCatalogue(): Promise<CatalogueProduct[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.products;
  const key = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
  const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "glowvai-38bde";
  if (!key) throw new Error("The GlowVai catalogue is not set up in this build.");
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(project)}/databases/(default)/documents:runQuery?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "products" }],
        where: { fieldFilter: { field: { fieldPath: "status" }, op: "IN", value: { arrayValue: { values: LIVE_STATUSES.map((s) => ({ stringValue: s })) } } } },
      },
    }),
  });
  if (!res.ok) throw new Error("The GlowVai catalogue is not responding right now.");
  const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue> } }[];
  if (!Array.isArray(rows)) throw new Error("The GlowVai catalogue sent a reply we could not read.");
  const products: CatalogueProduct[] = [];
  for (const r of rows) {
    if (!r.document) continue;
    const p = toCatalogueProduct(r.document.name, r.document.fields ?? {});
    if (p) products.push(p);
  }
  products.sort((a, b) => a.brandName.localeCompare(b.brandName) || a.productName.localeCompare(b.productName));
  cache = { at: Date.now(), products };
  return products;
}

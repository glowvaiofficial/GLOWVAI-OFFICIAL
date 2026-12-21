// Distinct brand names of PUBLISHED products for the wizard's brand picker. Cached in memory for 5 minutes per server instance.
export const BRAND_CACHE_MS = 5 * 60_000;
export const MAX_BRANDS = 500;

let cache: { at: number; value: string[] } | null = null;
export const resetBrandCache = (): void => { cache = null; };

/** Sorted, de-duplicated (case-insensitive), at most MAX_BRANDS. `load` returns raw `brand` values of published products. */
export function distinctBrands(raw: unknown[]): string[] {
  const byKey = new Map<string, string>();
  for (const v of raw) {
    const name = typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 80) : "";
    if (name.length < 2) continue;
    const k = name.toLowerCase();
    if (!byKey.has(k)) byKey.set(k, name);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })).slice(0, MAX_BRANDS);
}

export async function cachedBrands(load: () => Promise<unknown[]>, now = Date.now()): Promise<string[]> {
  if (cache && now - cache.at < BRAND_CACHE_MS) return cache.value;
  const value = distinctBrands(await load());
  cache = { at: now, value };
  return value;
}

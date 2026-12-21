import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { overLimit } from "@/lib/shop/server";
import { firestoreCatalogReader } from "@/lib/catalog/firestoreReader";
import { findCatalogMatch, parseMatchBody } from "@/lib/catalog/service";
import { toPublicProduct } from "@/lib/catalog/findMatches";

export const dynamic = "force-dynamic";

const MAX_CANDIDATES = 5;

// Does this product already exist in the GlowVai catalogue? Read-only: up to ~85 document reads (barcode 5, key 5, brand 2x40).
// Per-minute limits in memory plus a shared hourly cap per store. Returns a safe public subset only, never a stock or vendor field.
export const POST = vendorRoute({ route: "catalog-match", ip: perMinute(60), user: perMinute(20) }, async ({ req, me }) => {
  const parsed = parseMatchBody(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  if (await overLimit(`user:vendor-catalog-match-hour:${me.uid}`, 300, 3_600_000, true)) throw new VendorError("RATE_LIMITED", 429);

  const result = await findCatalogMatch(firestoreCatalogReader(), parsed.value);
  const candidates = result.candidates.slice(0, MAX_CANDIDATES).map((c) => ({ product: toPublicProduct(c.product), variantId: c.variantId, reason: c.reason }));
  return {
    match: {
      kind: result.kind,
      ...(result.product ? { product: toPublicProduct(result.product), variantId: result.variantId ?? null } : {}),
      candidates,
    },
  };
});

export const OPTIONS = preflight;

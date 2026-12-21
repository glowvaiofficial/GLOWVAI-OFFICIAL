import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { overLimit } from "@/lib/shop/server";
import { firestoreCatalogReader } from "@/lib/catalog/firestoreReader";
import { parseMatchBody } from "@/lib/catalog/service";
import { findImages, glowvaiCatalogueSource, type ImageSource } from "@/lib/catalog/imageSources";

export const dynamic = "force-dynamic";

// Picture suggestions from approved sources only (see lib/catalog/imageSources.ts: today just the GlowVai catalogue; no web
// fetch, no scraping). Read-only: one bounded brand query (at most about 80 document reads). Body {brand,name,variant?,size?}.
export const POST = vendorRoute({ route: "catalog-find-image", ip: perMinute(60), user: perMinute(15) }, async ({ req, me }) => {
  const parsed = parseMatchBody(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  if (await overLimit(`user:vendor-catalog-find-image-hour:${me.uid}`, 120, 3_600_000, true)) throw new VendorError("RATE_LIMITED", 429);
  const { brand, name, variant, size } = parsed.value;
  const sources: ImageSource[] = [glowvaiCatalogueSource(firestoreCatalogReader())];
  const results = await findImages(sources, { brand, name, variant, size });
  return { results };
});

export const OPTIONS = preflight;

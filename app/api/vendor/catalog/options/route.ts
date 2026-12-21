import { db } from "@/lib/shop/server";
import { readCategories } from "@/lib/shop/categoriesStore";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { ATTRIBUTE_OPTIONS, mergeAdminTree } from "@/lib/catalog/options";
import { cachedBrands } from "@/lib/catalog/brands";
import { loadApprovedBrandNames, loadPublishedBrandValues } from "@/lib/catalog/brandLoader";

export const dynamic = "force-dynamic";

// The lists the Add Product wizard shows. Static lists from lib/catalog/options.ts are the source; the admin category tree
// (admin_config/categories, cached 60 s) can only add subcategories to a matching category. Brands: distinct brand of
// PUBLISHED products plus APPROVED catalogBrands names, cached 5 min in memory. Read-only. Cost: 1 read for the tree (cached) and, when the brand cache is
// cold, at most BRAND_READ_LIMIT product reads.
export const GET = vendorRoute({ route: "catalog-options", ip: perMinute(120), user: perMinute(30) }, async () => {
  const store = db();
  const tree = await readCategories(store);
  // Published-product brands UNION approved catalogBrands names (pending and rejected are never listed).
  const brands = await cachedBrands(async () => [...(await loadPublishedBrandValues(store)), ...(await loadApprovedBrandNames(store))]);
  return { categories: mergeAdminTree(tree), attributes: ATTRIBUTE_OPTIONS, brands };
});

export const OPTIONS = preflight;

import { db } from "@/lib/shop/server";
import { readCategories } from "@/lib/shop/categoriesStore";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { ATTRIBUTE_OPTIONS, mergeAdminTree } from "@/lib/catalog/options";
import { cachedBrands } from "@/lib/catalog/brands";
import { isAttachable } from "@/lib/catalog/types";

export const dynamic = "force-dynamic";

const BRAND_READ_LIMIT = 1000;

// The lists the Add Product wizard shows. Static lists from lib/catalog/options.ts are the source; the admin category tree
// (admin_config/categories, cached 60 s) can only add subcategories to a matching category. Brands: distinct brand of
// PUBLISHED products, cached 5 min in memory. Read-only. Cost: 1 read for the tree (cached) and, when the brand cache is
// cold, at most BRAND_READ_LIMIT product reads.
export const GET = vendorRoute({ route: "catalog-options", ip: perMinute(120), user: perMinute(30) }, async () => {
  const store = db();
  const tree = await readCategories(store);
  const brands = await cachedBrands(async () => {
    const snap = await store.collection("products").where("status", "==", "PUBLISHED").select("brandName", "brand", "approvalStatus", "status").limit(BRAND_READ_LIMIT).get();
    return snap.docs.filter((d) => isAttachable(d.data())).map((d) => d.get("brandName") || d.get("brand"));
  });
  return { categories: mergeAdminTree(tree), attributes: ATTRIBUTE_OPTIONS, brands };
});

export const OPTIONS = preflight;

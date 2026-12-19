import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { computeOffers } from "@/lib/vendor/insights";
import { loadEnabledOffers, loadInventory, loadProducts } from "@/lib/vendor/insightsStore";

export const dynamic = "force-dynamic";

// Active admin coupons and promos (the same "offers" collection checkout reads), with this store's products each covers.
// Customer-facing facts only. Read only.
export const GET = vendorRoute({ route: "offers", ip: perMinute(300), user: perMinute(30) }, async ({ me }) => {
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const [offers, inventory] = await Promise.all([loadEnabledOffers(), loadInventory(me.uid)]);
  const products = await loadProducts([...new Set(inventory.map((r) => r.productId))]);
  return { offers: computeOffers({ offers, products, now: Date.now() }) };
});

export const OPTIONS = preflight;

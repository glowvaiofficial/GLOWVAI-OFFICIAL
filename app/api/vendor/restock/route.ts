import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { DEFAULT_RESTOCK_THRESHOLD, computeRestock } from "@/lib/vendor/insights";
import { loadProducts, loadSalesAndStock } from "@/lib/vendor/insightsStore";

export const dynamic = "force-dynamic";

// This store's products at or below the restock level (one level for all products: inventory rows store none). Read only.
export const GET = vendorRoute({ route: "restock", ip: perMinute(300), user: perMinute(30) }, async ({ me }) => {
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadSalesAndStock(me.uid);
  const names = await loadProducts([...new Set(data.inventory.map((r) => r.productId))]);
  const items = computeRestock({ window: data.window, inventory: data.inventory, names: new Map([...names].map(([id, p]) => [id, p.name])) });
  return { defaultThreshold: DEFAULT_RESTOCK_THRESHOLD, items };
});

export const OPTIONS = preflight;

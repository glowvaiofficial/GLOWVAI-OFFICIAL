import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { computeRecommendations } from "@/lib/vendor/insights";
import { loadProducts, loadSalesAndStock } from "@/lib/vendor/insightsStore";

export const dynamic = "force-dynamic";

// What to restock and what sold before it ran out, counted from this store's own delivered orders (last 30 days) and its
// own inventory. No predictions, no other store's data. Read only.
export const GET = vendorRoute({ route: "recommendations", ip: perMinute(300), user: perMinute(30) }, async ({ me }) => {
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);
  const data = await loadSalesAndStock(me.uid);
  const names = await loadProducts([...new Set([...data.window.sold.keys(), ...data.inventory.map((r) => r.productId)])]);
  const r = computeRecommendations({ window: data.window, inventory: data.inventory, names: new Map([...names].map(([id, p]) => [id, p.name])) });
  return { ...r };
});

export const OPTIONS = preflight;

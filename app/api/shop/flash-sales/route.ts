import { NextRequest } from "next/server";
import { isLiveStatus } from "@/lib/catalog/liveStatus";
import { db, json, limitByIp } from "@/lib/shop/server";
import { loadFlashSales, flashUnitsUsed } from "@/lib/shop/flashPricing";
import { discountRules } from "@/lib/shop/pricingStore";
import { priceWithDiscount } from "@/lib/pricing/productDiscounts";
import { productMrp } from "@/lib/vendor/validation";
import { bestSaleFor, saleUnitPrice } from "@/lib/shop/flashSales";
import { fromPrice, readProductVariants, type ProductDoc } from "@/lib/shop/variants";

export const dynamic = "force-dynamic";

// The flash sales running now, for customers. Public and read only. A sale shows only while it is on and inside its
// window, lists only products that are published, and shows the units left. A sold-out sale is not listed.
// ?catalogue=2 (the app that shows imported products) lists those products too; without it an old client never gets one.
// Prices are worked out from the catalogue here. Limit: 120 requests a minute per IP address.
export async function GET(req: NextRequest) {
  const limited = limitByIp(req, "shop-flash-sales", 120);
  if (limited) return limited;
  const wholeCatalogue = req.nextUrl.searchParams.get("catalogue") === "2";
  try {
    const store = db();
    const now = Date.now();
    const live = (await loadFlashSales(store)).filter((s) => now >= s.startsAt && now < s.endsAt);
    const out: {
      id: string;
      name: string;
      endsAt: number;
      discountPercent: number;
      remaining: number | null;
      items: { productId: string; name: string; price: number; salePrice: number }[];
    }[] = [];
    const usage = new Map<string, { sold: number; forCustomer: number }>();
    const remainingOf = new Map<string, number | null>();
    for (const sale of live) {
      const used = await flashUnitsUsed(store, sale.id, null);
      usage.set(sale.id, used);
      remainingOf.set(sale.id, sale.stockCap === null ? null : Math.max(0, sale.stockCap - used.sold));
    }
    const byId = new Map(live.map((s) => [s.id, s]));
    const catalogue = new Map<string, { name: string; price: number; mrp: number; category: string }>();
    const productIds = [...new Set(live.flatMap((s) => s.productIds))];
    const snaps = productIds.length ? await store.getAll(...productIds.map((id) => store.collection("products").doc(id))) : [];
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const p = snap.data() as ProductDoc & { category?: unknown };
      if (p.status !== "PUBLISHED" && !(wholeCatalogue && isLiveStatus(p.status))) continue;
      const stored = readProductVariants(p.variants);
      const { price, mrp } = stored.ok && stored.variants && stored.variants.length > 0 ? fromPrice(stored.variants) : { price: Math.round(Number(p.brandPrice) || 0), mrp: productMrp(p as Record<string, unknown>) };
      if (price <= 0) continue;
      catalogue.set(snap.id, { name: String(p.productName ?? ""), price, mrp, category: String(p.category ?? "") });
    }
    // One product is shown under one sale only: the best live one with units left (lowest price, tie by earliest end).
    const perSale = new Map<string, { productId: string; name: string; price: number; salePrice: number }[]>();
    const rules = await discountRules(store, now);
    for (const [productId, info] of catalogue) {
      const sale = bestSaleFor(live, productId, now, info.price, (id) => usage.get(id));
      if (!sale) continue;
      // A product discount that already gives a price as low is what the customer gets: not shown as a flash sale.
      if (priceWithDiscount(rules, { id: productId, category: info.category, price: info.price, mrp: info.mrp }, now).price <= saleUnitPrice(info.price, sale.discountPercent)) continue;
      const list = perSale.get(sale.id) ?? [];
      list.push({ productId, name: info.name, price: info.price, salePrice: saleUnitPrice(info.price, sale.discountPercent) });
      perSale.set(sale.id, list);
    }
    for (const [saleId, items] of perSale) {
      const sale = byId.get(saleId)!;
      out.push({ id: sale.id, name: sale.name, endsAt: sale.endsAt, discountPercent: sale.discountPercent, remaining: remainingOf.get(saleId) ?? null, items });
    }
    out.sort((a, b) => a.endsAt - b.endsAt || a.id.localeCompare(b.id));
    const res = json({ ok: true, sales: out });
    res.headers.set("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=60");
    return res;
  } catch {
    return json({ ok: true, sales: [] });
  }
}

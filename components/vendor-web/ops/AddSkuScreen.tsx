"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { fetchInventory, saveInventory } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { CATALOGUE_CATEGORIES, fetchCatalogue, matchesCatalogueSearch, type CatalogueProduct } from "@/lib/vendor-web/ops/catalogue";
import { parseStockInput } from "@/lib/vendor-web/ops/inventory";
import { formatRupees } from "@/lib/vendor-web/ops/time";
import { ProductHead, StockStepper } from "./InventoryParts";

/**
 * Add from the GlowVai catalogue: products you do not stock yet. Names, pictures and prices come from the catalogue, so no
 * duplicate products are created. A product that is not in the catalogue can be requested from GlowVai instead.
 */
export function AddSkuScreen() {
  const [catalogue, setCatalogue] = useState<CatalogueProduct[] | null>(null);
  const [stocked, setStocked] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const [added, setAdded] = useState<string[]>([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [cat, inv] = await Promise.all([fetchCatalogue(), fetchInventory()]);
      setCatalogue(cat);
      setStocked(new Set(inv.items.filter((l) => l.variantId === null).map((l) => l.productId)));
    } catch (err) {
      setError(messageFor(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const notStocked = useMemo(() => (catalogue && stocked ? catalogue.filter((p) => !stocked.has(p.id)) : []), [catalogue, stocked]);
  const shown = notStocked.filter((p) => (category === "All" || p.category === category) && matchesCatalogueSearch(p, query));

  async function add(p: CatalogueProduct) {
    const stock = parseStockInput(qty[p.id] ?? "10");
    if (!stock.ok) {
      setRowError({ id: p.id, text: stock.error });
      return;
    }
    setBusyId(p.id);
    setRowError(null);
    try {
      await saveInventory([{ productId: p.id, stock: stock.value, isAvailable: true }]);
      setStocked((s) => new Set([...(s ?? []), p.id]));
      setAdded((a) => [p.productName, ...a]);
    } catch (err) {
      setRowError({ id: p.id, text: messageFor(err) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <BackLink href="/vendor/inventory" label="Inventory" />
      <div>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Add from catalogue</h1>
        <p className="mt-1 text-[14px] leading-relaxed text-[#4F5B76]">Pick a GlowVai product, set how many you have, and add it to your store. Names, pictures and prices come from the catalogue.</p>
      </div>

      {error ? (
        <Notice tone="error" title="The catalogue did not load" onRetry={() => void load()} retrying={false}>
          {error}
        </Notice>
      ) : null}
      {!error && (!catalogue || !stocked) ? <Skeleton lines={4} /> : null}
      {added.length > 0 ? <Notice tone="success">Added {added[0]} to your store{added.length > 1 ? ` (${added.length} added this visit)` : ""}.</Notice> : null}

      {catalogue && stocked ? (
        <>
          <input type="search" aria-label="Search the GlowVai catalogue" placeholder="Search brand, product or active" value={query} onChange={(e) => setQuery(e.target.value)} className="min-h-[48px] w-full rounded-xl border border-[#0B1B3F]/[0.09] bg-white px-4 text-[15px]" />
          <div role="group" aria-label="Category" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {["All", ...CATALOGUE_CATEGORIES].map((c) => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-[44px] shrink-0 rounded-full px-4 text-[14px] font-semibold ${category === c ? "bg-[#0057FB] text-white" : "border border-[#0B1B3F]/[0.09] bg-white text-[#0B1B3F]"}`}>
                {c === "All" ? "All categories" : c}
              </button>
            ))}
          </div>

          {catalogue.length === 0 ? <EmptyState title="No products in the catalogue yet" body="GlowVai has not published any products yet. Check again later." /> : null}
          {catalogue.length > 0 && notStocked.length === 0 ? <EmptyState title="Every GlowVai product is in your store" body="Nothing left to add. Not finding a product? Request it from GlowVai." /> : null}
          {notStocked.length > 0 && shown.length === 0 ? <EmptyState title="No match in the GlowVai catalogue" body="Try another search or category, or request the product from GlowVai." /> : null}

          <ul className="flex flex-col gap-3">
            {shown.map((p) => (
              <li key={p.id}>
                <Card className="!p-4">
                  <ProductHead productId={p.id} product={p} note={`${p.category}${p.price ? ` · ${formatRupees(p.price)}` : ""}`} />
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div className="w-full max-w-[260px]">
                      <label htmlFor={`add-${p.id}`} className="mb-1 block text-[14px] font-semibold text-[#0B1B3F]">Stock to add</label>
                      <StockStepper value={qty[p.id] ?? "10"} onChange={(next) => setQty((q) => ({ ...q, [p.id]: next }))}>
                        <input id={`add-${p.id}`} inputMode="numeric" value={qty[p.id] ?? "10"} onChange={(e) => setQty((q) => ({ ...q, [p.id]: e.target.value }))} className="min-h-[48px] w-full rounded-xl border border-[#0B1B3F]/[0.09] bg-white px-3 text-center text-[16px] tabular-nums" />
                      </StockStepper>
                    </div>
                    <Button loading={busyId === p.id} disabled={busyId !== null} onClick={() => void add(p)} aria-label={`Add ${p.productName} to my store`}>
                      Add to my store
                    </Button>
                  </div>
                  {rowError?.id === p.id ? <p role="alert" className="mt-2 text-[14px] text-[#B42318]">{rowError.text}</p> : null}
                </Card>
              </li>
            ))}
          </ul>

          <p className="text-[14px] text-[#4F5B76]">
            Not in the catalogue?{" "}
            <Link href="/vendor/product-requests" className="font-semibold text-[#0057FB] underline underline-offset-2">
              Request a product from GlowVai
            </Link>
          </p>
        </>
      ) : null}
    </div>
  );
}

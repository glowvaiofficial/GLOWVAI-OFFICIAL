"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, Clock, Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Section, SectionTitle, RingNode, chipClass, pillGhost, focusRing } from "./shared";
import { bestsellerProducts } from "@/config/content";
import { useCartStore } from "@/lib/store/cart";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { track } from "@/lib/analytics";
import { routineProducts, brandSourcePlaceholder } from "@/config/home-content";

const routine = routineProducts;

type Bestseller = (typeof bestsellerProducts)[number];
const toCartItem = (p: Bestseller) => ({
  id: p.id,
  slug: p.slug,
  name: p.name,
  size: p.size,
  price: p.price,
  mrp: p.originalPrice ?? p.price,
  image: getAssetPath(p.image),
});

export function FeaturedProducts() {
  const addItem = useCartStore((s) => s.addItem);
  const [added, setAdded] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const items = routine
    .map((r) => ({ ...r, data: bestsellerProducts.find((p) => p.slug === r.slug) }))
    .filter((r): r is (typeof routine)[number] & { data: (typeof bestsellerProducts)[number] } => Boolean(r.data));

  const flash = (message: string) => {
    setToast(message);
    // One timer only, so a second add does not inherit the first one's countdown.
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };

  const handleAdd = (id: string) => {
    const item = items.find((i) => i.data.id === id);
    if (item) track("add_to_cart", { product_slug: item.slug, price: item.data.price, source: "landing_card" });
    if (item) addItem(toCartItem(item.data));
    setAdded((prev) => ({ ...prev, [id]: true }));
    setTimeout(() => setAdded((prev) => ({ ...prev, [id]: false })), 1500);
    flash("Added to bag");
  };

  const handleAddAll = () => {
    items.forEach((i) => {
      track("add_to_cart", { product_slug: i.slug, price: i.data.price, source: "routine_button" });
      addItem(toCartItem(i.data));
    });
    flash("Full routine added to bag");
  };

  const total = items.reduce((sum, i) => sum + i.data.price, 0);
  const mrpTotal = items.reduce((sum, i) => sum + (i.data.originalPrice ?? i.data.price), 0);

  return (
    <Section id="products" labelledBy="products-title" pad="md">
      <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <SectionTitle id="products-title">Start with the basics.</SectionTitle>
          <p className="mt-4 max-w-[52ch] text-ink-muted">Cleanse, treat, moisturise, protect. Four steps is plenty.</p>
        </div>
        <Link href="/shop" className={`${pillGhost} hidden md:inline-flex`}>
          <span>View all products</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-6">
        {items.map((p, i) => {
          const sale = p.data.price;
          const mrp = p.data.originalPrice ?? sale;
          const discount = mrp > sale ? Math.round(((mrp - sale) / mrp) * 100) : 0;
          return (
            <li key={p.slug} data-product-slug={p.slug} className="gv-reveal flex flex-col">
              <p className="mb-3 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">
                <RingNode className="h-7 w-7 text-[11px]">{i + 1}</RingNode>
                <span>{p.step}</span>
                {i < items.length - 1 && <span aria-hidden="true" className="gv-hairline hidden h-px flex-1 lg:block" />}
              </p>
              <div className="gv-lift flex flex-1 flex-col rounded-[28px] bg-white p-2.5 shadow-card sm:p-3">
                <div className="relative mb-4 aspect-square overflow-hidden rounded-[20px] bg-paper">
                  {discount > 0 && (
                    <span className="absolute left-3 top-3 z-10 rounded-full bg-white/90 px-2.5 py-1 font-mono text-xs font-medium text-brand gv-ring-soft">
                      {discount}% off
                    </span>
                  )}
                  <Image
                    src={getAssetPath(p.image)}
                    alt={`${p.name}, ${p.data.size}`}
                    fill
                    sizes="(max-width: 1024px) 45vw, 280px"
                    className="object-cover"
                  />
                </div>

                <div className="flex flex-1 flex-col p-1.5 pt-0 sm:p-2.5 sm:pt-0">
                  <div className="mb-3">
                    <span className={chipClass}>{p.skin}</span>
                  </div>

                  <h3 title={p.name} className="line-clamp-3 font-display text-base font-semibold leading-snug text-ink [overflow-wrap:anywhere] sm:text-lg">
                    <Link href={`/product/${p.slug}`} className={`rounded hover:text-brand ${focusRing}`}>
                      {p.name}
                    </Link>
                  </h3>
                  <p className="mt-1.5 hidden line-clamp-2 text-[15px] leading-snug text-ink-muted min-[480px]:block">{p.descriptor}</p>
                  <ul className="mt-3 hidden flex-wrap gap-2 min-[480px]:flex" aria-label="Key actives">
                    {p.actives.slice(0, 3).map((a) => (
                      <li key={a} className="rounded-full border border-ink/15 px-2.5 py-0.5 text-[13px] text-ink-muted">
                        {a}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-4 flex items-baseline gap-2 [font-feature-settings:'tnum']">
                    <span className="sr-only">Sale price</span>
                    <data value={sale} className="font-display text-xl font-semibold text-ink">
                      {formatPrice(sale)}
                    </data>
                    {discount > 0 && (
                      <>
                        <span className="sr-only">MRP</span>
                        <s className="text-[15px] text-ink-light">{formatPrice(mrp)}</s>
                      </>
                    )}
                  </div>

                  <div className="mt-auto pt-4">
                    <Button
                      variant="primary"
                      size="sm"
                      className="w-full rounded-full"
                      onClick={() => handleAdd(p.data.id)}
                      aria-label={`Add ${p.name} to bag`}
                    >
                      {added[p.data.id] ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                      <span>{added[p.data.id] ? "Added" : "Add"}</span>
                    </Button>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="gv-ring-soft mt-10 flex flex-col gap-5 rounded-[28px] bg-white/90 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="font-display text-lg font-semibold text-ink [font-feature-settings:'tnum']">
            Full routine: {items.length} products, {formatPrice(total)}
          </p>
          <p className="mt-0.5 text-sm text-ink-light [font-feature-settings:'tnum']">MRP {formatPrice(mrpTotal)}</p>
        </div>
        <Button variant="primary" size="md" onClick={handleAddAll} className="rounded-full sm:w-auto">
          <span>Add full routine</span>
        </Button>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-[13px] text-ink-light">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        About 15 minutes in Vijayawada, depending on distance and stock.
      </p>
      {brandSourcePlaceholder && <p className="mt-2 max-w-[62ch] text-sm text-ink-light">{brandSourcePlaceholder}</p>}
      <Link href="/shop" className={`${pillGhost} mt-5 md:hidden`}>
        <span>View all products</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-[300] flex w-[min(420px,calc(100vw-32px))] -translate-x-1/2 items-center justify-between gap-4 rounded-full bg-ink px-5 py-3.5 text-white md:bottom-8"
        >
          <span>{toast}</span>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("gv:open-cart"))}
            className="cursor-pointer rounded font-semibold underline underline-offset-[3px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            View bag
          </button>
        </div>
      )}
    </Section>
  );
}

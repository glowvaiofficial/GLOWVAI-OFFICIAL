import React from "react";
import Link from "next/link";
import { ArrowRight, Clock } from "lucide-react";
import { Section, SectionTitle, RingNode, pillGhost } from "./shared";
import { GET_APP_HREF } from "@/config/app";
import { routineSteps } from "@/config/home-content";
import { loadSharedProduct } from "@/lib/shop/productSharePage";
import { priceLabel } from "@/lib/shop/productShareMeta";

// The four steps, each with a real product from the shop. Nothing is sold here: buying happens in the app.
export async function FeaturedProducts() {
  const steps = await Promise.all(routineSteps.map(async (s) => ({ ...s, product: await loadSharedProduct(s.productId) })));

  return (
    <Section id="products" labelledBy="products-title" pad="md">
      <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <SectionTitle id="products-title">Start with the basics.</SectionTitle>
          <p className="mt-4 max-w-[52ch] text-ink-muted">Cleanse, treat, moisturise, protect. Four steps is plenty.</p>
        </div>
        <Link href={GET_APP_HREF} data-track="shop_cta_click" data-track-location="routine" className={`${pillGhost} hidden md:inline-flex`}>
          <span>Shop in the app</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-4 lg:gap-x-6">
        {steps.map(({ step, what, product }, i) => (
          <li key={step} className="gv-reveal flex flex-col">
            <p className="mb-3 flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <RingNode className="h-7 w-7 text-[11px]">{i + 1}</RingNode>
              <span>{step}</span>
              {i < steps.length - 1 && <span aria-hidden="true" className="gv-hairline hidden h-px flex-1 lg:block" />}
            </p>
            <div className="flex flex-1 flex-col rounded-[28px] bg-white p-2.5 shadow-card sm:p-3">
              {product?.picture && (
                <div className="relative mb-4 aspect-square overflow-hidden rounded-[20px] bg-white">
                  {/* Shop pictures are stored outside the site, so they are shown as plain images. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={product.picture} alt={product.name} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-contain" />
                </div>
              )}
              <div className="flex flex-1 flex-col p-1.5 pt-0 sm:p-2.5 sm:pt-0">
                {product?.brand && <p className="text-[14px] text-ink-muted">{product.brand}</p>}
                <h3 className="mt-0.5 line-clamp-3 font-display text-base font-semibold leading-snug text-ink [overflow-wrap:anywhere] sm:text-lg">{product?.name ?? what}</h3>
                {product && priceLabel(product.price) && (
                  <p className="mt-auto pt-3 font-display text-xl font-semibold text-ink [font-feature-settings:'tnum']">{priceLabel(product.price)}</p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-8 flex items-center gap-1.5 text-[13px] text-ink-light">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        About 15 minutes in Vijayawada, depending on distance and stock.
      </p>
      <Link href={GET_APP_HREF} data-track="shop_cta_click" data-track-location="routine" className={`${pillGhost} mt-5 md:hidden`}>
        <span>Shop in the app</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </Section>
  );
}

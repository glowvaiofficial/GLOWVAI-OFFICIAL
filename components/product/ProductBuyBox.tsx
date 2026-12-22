"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Product } from "@/config/products";
import { useCartStore } from "@/lib/store/cart";
import { useSelectedSize } from "@/lib/store/selected-size";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { siteConfig } from "@/config/site";
import { computeDiscountPercent } from "@/lib/catalog";
import { Check, Minus, Plus, ShoppingBag, MessageCircle } from "lucide-react";
import { focusRing, pillCta, chipClass } from "@/components/home/shared";
import { concernPages } from "@/config/concerns";
import "@/components/pages/inner-pages.css";

interface ProductBuyBoxProps {
  product: Product;
}

export function ProductBuyBox({ product }: ProductBuyBoxProps) {
  const selectedSize = useSelectedSize((s) => s.sizes[product.id]) ?? product.size;
  const setSize = useSelectedSize((s) => s.setSize);
  const [quantity, setQuantity] = useState(1);
  const [isAdded, setIsAdded] = useState(false);
  const addItem = useCartStore((s) => s.addItem);

  const activePrice = product.sizes?.find((s) => s.size === selectedSize)?.price || product.price;
  const activeMrp = product.sizes?.find((s) => s.size === selectedSize)?.mrp || product.mrp;
  const discount = computeDiscountPercent(activePrice, activeMrp);

  const handleAddToCart = () => {
    addItem({
      id: `${product.id}-${selectedSize}`,
      slug: product.slug,
      name: product.name,
      size: selectedSize,
      price: activePrice,
      mrp: activeMrp,
      image: getAssetPath(product.images[0] || "/images/hero/product.webp"),
      quantity,
    });
    setIsAdded(true);
    setTimeout(() => setIsAdded(false), 2000);
  };

  const whatsappMessage = encodeURIComponent(
    `Hello GLOW VAI, I would like to buy: ${product.name} (${selectedSize}) x${quantity} - ₹${activePrice * quantity}. Page: ${siteConfig.url}/product/${product.slug}`
  );

  const stepper = `w-11 h-11 rounded-full border-[1.5px] border-ink/20 bg-white flex items-center justify-center hover:border-brand hover:text-brand transition-colors duration-200 ${focusRing}`;

  // Concern tags come only from the product's own data. A concern with a landing page links to it.
  const concernTags = (product.concerns ?? []).map((key) => {
    const page = concernPages.find((c) => c.key === key);
    return { key, label: page?.name ?? key.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()), href: page ? `/concerns/${page.slug}` : undefined };
  });
  const skinTypes = product.skinTypes ?? [];

  return (
    <div id="buy-box" className="gv-pg-card gv-ring-soft p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <p className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted">{product.category}</p>
        <h1 className="font-display font-semibold text-[clamp(1.75rem,1.4rem+1.5vw,2.5rem)] leading-[1.05] tracking-[-0.02em]">{product.name}</h1>
        <p className="text-[15px] text-ink-muted">{product.tagline}</p>
        {(concernTags.length > 0 || skinTypes.length > 0) && (
          <div className="space-y-2 pt-2">
            {concernTags.length > 0 && (
              <ul className="flex flex-wrap items-center gap-2" aria-label="Skin concerns this product is for">
                {concernTags.map((t) => (
                  <li key={t.key}>
                    {t.href ? (
                      <Link href={t.href} className={`${chipClass} min-h-[44px] hover:bg-brand/15 ${focusRing}`}>{t.label}</Link>
                    ) : (
                      <span className={chipClass}>{t.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {skinTypes.length > 0 && (
              <p className="text-[13px] text-ink-light">
                <span className="font-medium text-ink">Skin types: </span>
                {skinTypes.join(", ")}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="border-y border-brand/15 py-5 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="font-display font-semibold text-4xl [font-feature-settings:'tnum']">{formatPrice(activePrice)}</span>
          {activeMrp && activeMrp > activePrice && <span className="text-base text-ink-light line-through">{formatPrice(activeMrp)}</span>}
          {discount > 0 && <span className="rounded-full bg-brand/10 px-2.5 py-1 font-mono text-xs uppercase tracking-[0.1em] text-brand">{discount}% off</span>}
        </div>
        <p className="text-[13px] text-ink-light">Inclusive of all taxes.</p>
      </div>

      {product.sizes && product.sizes.length > 1 && (
        <fieldset>
          <legend className="font-mono text-xs uppercase tracking-[0.12em] text-ink-muted mb-2">Size</legend>
          <div className="flex flex-wrap gap-2">
            {product.sizes.map((sz) => {
              const on = selectedSize === sz.size;
              return (
                <button
                  key={sz.size}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSize(product.id, sz.size)}
                  className={`min-h-[44px] px-5 rounded-full border-[1.5px] text-[15px] font-semibold transition-colors duration-200 ${focusRing} ${
                    on ? "bg-brand border-brand text-white" : "bg-white border-ink/20 text-ink hover:border-brand"
                  }`}
                >
                  {sz.size}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap items-stretch gap-3">
        <div className="flex items-center gap-2" role="group" aria-label="Quantity">
          <button type="button" onClick={() => setQuantity((q) => Math.max(1, q - 1))} className={stepper} aria-label="Decrease quantity">
            <Minus className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="w-8 text-center font-semibold text-lg [font-feature-settings:'tnum']" aria-live="polite">
            {quantity}
          </span>
          <button type="button" onClick={() => setQuantity((q) => q + 1)} className={stepper} aria-label="Increase quantity">
            <Plus className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          onClick={handleAddToCart}
          className={`${pillCta} flex-[1_1_180px] whitespace-nowrap !px-5 !text-[15px]`}
        >
          {isAdded ? <Check className="w-5 h-5" aria-hidden="true" /> : <ShoppingBag className="w-5 h-5" aria-hidden="true" />}
          <span aria-live="polite">{isAdded ? "Added to bag" : "Add to bag"}</span>
        </button>
      </div>

      {siteConfig.phone && siteConfig.phone.trim() !== "" && (
        <a
          href={`https://wa.me/${siteConfig.phone.replace(/[^0-9]/g, "")}?text=${whatsappMessage}`}
          target="_blank"
          rel="noopener noreferrer"
          className={`w-full inline-flex items-center justify-center gap-2 min-h-[52px] rounded-full border-[1.5px] border-ink/20 bg-white font-semibold text-[15px] transition-colors duration-200 hover:border-brand hover:text-brand ${focusRing}`}
        >
          <MessageCircle className="w-5 h-5" aria-hidden="true" />
          <span>Order on WhatsApp</span>
        </a>
      )}

      {product.countryOfOrigin && <ul className="border-t border-brand/15 pt-4 space-y-2 text-[14px] text-ink-muted">
        <li>Made in {product.countryOfOrigin}.</li>
      </ul>}
    </div>
  );
}

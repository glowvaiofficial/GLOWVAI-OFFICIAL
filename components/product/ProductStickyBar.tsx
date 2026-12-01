"use client";

import React, { useEffect, useState } from "react";
import { Check, ShoppingBag } from "lucide-react";
import type { Product } from "@/config/products";
import { useCartStore } from "@/lib/store/cart";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { pillCta } from "@/components/home/shared";

/**
 * Phone-only bar that keeps the price and "Add to bag" in reach once the buy box has scrolled out of view.
 * It adds the default size, quantity 1; size and quantity are chosen in the buy box above.
 */
export function ProductStickyBar({ product }: { product: Product }) {
  const [visible, setVisible] = useState(false);
  const [added, setAdded] = useState(false);
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    const target = document.getElementById("buy-box");
    if (!target || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      // Show the bar once the buy box is above the screen, not while it is still below.
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    io.observe(target);
    return () => io.disconnect();
  }, []);

  const add = () => {
    addItem({
      id: `${product.id}-${product.size}`,
      slug: product.slug,
      name: product.name,
      size: product.size,
      price: product.price,
      mrp: product.mrp,
      image: getAssetPath(product.images[0] || "/images/hero/product.webp"),
      quantity: 1,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-x-0 bottom-0 z-[60] border-t border-brand/15 bg-white/95 shadow-[0_-10px_28px_-12px_rgba(20,40,110,0.25)] backdrop-blur transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:hidden ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex min-h-[72px] items-center justify-between gap-4 px-[var(--gv-gutter)]">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight text-ink">{product.name}</p>
          <p className="font-display text-lg font-semibold leading-tight [font-feature-settings:'tnum']">{formatPrice(product.price)}</p>
        </div>
        <button type="button" onClick={add} tabIndex={visible ? 0 : -1} className={`${pillCta} !min-h-[48px] shrink-0 !px-5 !text-[15px]`}>
          {added ? <Check className="h-5 w-5" aria-hidden="true" /> : <ShoppingBag className="h-5 w-5" aria-hidden="true" />}
          <span aria-live="polite">{added ? "Added" : "Add to bag"}</span>
        </button>
      </div>
    </div>
  );
}

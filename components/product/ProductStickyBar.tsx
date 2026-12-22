"use client";

import React, { useState } from "react";
import { Check, ShoppingBag } from "lucide-react";
import type { Product } from "@/config/products";
import { useCartStore } from "@/lib/store/cart";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { pillCta } from "@/components/home/shared";
import { StickyActionBar } from "./StickyActionBar";

/**
 * Phone-only bar that keeps the price and "Add to bag" in reach once the buy box has scrolled out of view.
 * It adds the default size, quantity 1; size and quantity are chosen in the buy box above.
 */
export function ProductStickyBar({ product }: { product: Product }) {
  const [added, setAdded] = useState(false);
  const addItem = useCartStore((s) => s.addItem);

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
    <StickyActionBar watchId="buy-box">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold leading-tight text-ink">{product.name}</p>
        <p className="font-display text-lg font-semibold leading-tight [font-feature-settings:'tnum']">
          {formatPrice(product.price)}
          {product.size && <span className="ml-2 text-[13px] font-normal text-ink-muted">{product.size}</span>}
        </p>
      </div>
      <button type="button" onClick={add} className={`${pillCta} !min-h-[48px] shrink-0 !px-5 !text-[15px]`}>
        {added ? <Check className="h-5 w-5" aria-hidden="true" /> : <ShoppingBag className="h-5 w-5" aria-hidden="true" />}
        <span aria-live="polite">{added ? "Added" : "Add to bag"}</span>
      </button>
    </StickyActionBar>
  );
}

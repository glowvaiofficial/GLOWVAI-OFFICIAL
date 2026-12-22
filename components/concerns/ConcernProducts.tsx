"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Check, ShoppingBag } from "lucide-react";
import { useCartStore } from "@/lib/store/cart";
import { formatPrice, getAssetPath } from "@/lib/utils";
import { focusRing } from "@/components/home/shared";
import type { Product } from "@/config/products";
import { EmptyState } from "@/components/pages/PageKit";

export function ConcernProducts({ products }: { products: Product[] }) {
  const addItem = useCartStore((s) => s.addItem);
  const [added, setAdded] = useState<string | null>(null);

  if (products.length === 0) {
    return (
      <EmptyState title="Nothing listed yet" body="No products are listed for this concern yet.">
        <Link href="/shop" className={`gv-link-inline rounded font-semibold text-brand underline underline-offset-4 ${focusRing}`}>
          Browse the full shop
        </Link>
      </EmptyState>
    );
  }

  return (
    <ul className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6">
      {products.map((p) => (
        <li key={p.id} className="gv-card gv-tilt gv-reveal flex flex-col p-3 sm:p-4">
          <Link href={`/product/${p.slug}`} className={`block rounded ${focusRing}`}>
            <div className="relative aspect-[4/5] rounded-[18px] overflow-hidden bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)]">
              <Image src={getAssetPath(p.images[0] || "/images/hero/product.webp")} alt={p.name} fill sizes="(max-width: 1024px) 50vw, 25vw" className="object-cover" />
            </div>
            <p className="mt-3 font-mono text-xs uppercase tracking-[0.1em] text-ink-muted">{p.category}</p>
            <h3 className="font-display font-semibold text-base leading-snug">{p.name}</h3>
          </Link>
          <p className="mt-1 text-[14px] text-ink-muted line-clamp-2">{p.tagline}</p>
          <p className="mt-2 mb-3 font-semibold">
            {formatPrice(p.price)}
            {p.mrp > p.price && (
              <span className="ml-2 text-sm font-normal text-ink-light line-through">
                <span className="sr-only">MRP </span>
                {formatPrice(p.mrp)}
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={() => {
              addItem({ id: `${p.id}-${p.size}`, slug: p.slug, name: p.name, size: p.size, price: p.price, mrp: p.mrp, image: getAssetPath(p.images[0] || "/images/hero/product.webp") });
              setAdded(p.id);
              setTimeout(() => setAdded(null), 1800);
            }}
            className={`mt-auto inline-flex items-center justify-center gap-2 min-h-[44px] rounded-full bg-brand text-white font-semibold text-sm transition-colors hover:bg-brand-dark ${focusRing}`}
          >
            {added === p.id ? <Check className="w-4 h-4" aria-hidden="true" /> : <ShoppingBag className="w-4 h-4" aria-hidden="true" />}
            <span aria-live="polite">{added === p.id ? "Added" : "Add to bag"}</span>
            <span className="sr-only">: {p.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

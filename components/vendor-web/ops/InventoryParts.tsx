"use client";

import { Minus, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { parseStockInput, STOCK_MAX } from "@/lib/vendor-web/ops/inventory";
import type { CatalogueProduct } from "@/lib/vendor-web/ops/catalogue";

const STEP_BTN =
  "vw-press grid h-12 w-12 shrink-0 place-items-center rounded-full border border-[#0B1B3F]/[0.12] bg-white text-[#0B1B3F] disabled:cursor-not-allowed disabled:opacity-45";

/** [-] qty [+] around the stock field. The field is passed in so the page keeps its own validation and labels. */
export function StockStepper({ value, onChange, children }: { value: string; onChange: (next: string) => void; children: ReactNode }) {
  const parsed = parseStockInput(value);
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="One less in stock" disabled={!parsed.ok || parsed.value <= 0} onClick={() => parsed.ok && onChange(String(Math.max(0, parsed.value - 1)))} className={STEP_BTN}>
        <Minus aria-hidden="true" width={18} height={18} />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" aria-label="One more in stock" disabled={!parsed.ok || parsed.value >= STOCK_MAX} onClick={() => parsed.ok && onChange(String(Math.min(STOCK_MAX, parsed.value + 1)))} className={STEP_BTN}>
        <Plus aria-hidden="true" width={18} height={18} />
      </button>
    </div>
  );
}

/** Brand, name and picture for a stock line, or the product id when the catalogue could not be read. */
export function ProductHead({ productId, product, note }: { productId: string; product?: CatalogueProduct; note?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {product?.picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.picture} alt="" width={52} height={52} loading="lazy" className="h-[52px] w-[52px] shrink-0 rounded-xl bg-[#F4F7FD] object-cover" />
      ) : null}
      <div className="min-w-0">
        {product ? (
          <>
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4F5B76]">{product.brandName}</p>
            <p className="break-words text-[15px] font-semibold text-[#0B1B3F]">
              {product.productName}
              {product.volume ? ` · ${product.volume}` : ""}
            </p>
          </>
        ) : (
          <p className="break-all text-[15px] font-semibold text-[#0B1B3F]">Product {productId}</p>
        )}
        {note ? <p className="text-[12px] text-[#4F5B76]">{note}</p> : null}
      </div>
    </div>
  );
}

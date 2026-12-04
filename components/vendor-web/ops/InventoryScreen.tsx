"use client";

import { formatDate } from "@/lib/vendor-web/ops/time";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { ErrorState } from "@/components/vendor-web/ui/ErrorState";
import { peekCached } from "@/lib/vendor-web/api";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { Field, TextInput } from "@/components/vendor-web/ui/Field";
import { isVendorApiError } from "@/lib/vendor-web/errors";
import { fetchInventory, saveInventory, type InventoryResponse } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { chunkForSave, checkEdit, isLowStock, parseBulkPaste, parseStockInput, STOCK_MAX, SAVE_BATCH_MAX, type SaveItem } from "@/lib/vendor-web/ops/inventory";
import type { InventoryLine, VariantView } from "@/lib/vendor-web/ops/types";
import { UNSAVED_MESSAGE, canSave, shouldWarnOnLeave } from "@/lib/vendor-web/ops/unsaved";
import Link from "next/link";
import { Plus } from "lucide-react";
import { CATALOGUE_CATEGORIES, fetchCatalogue, matchesCatalogueSearch, type CatalogueProduct } from "@/lib/vendor-web/ops/catalogue";
import { ProductHead, StockStepper } from "./InventoryParts";

type Mode = "edit" | "count";

interface RowEdit {
  stock: string;
  isAvailable: boolean;
  price: string;
  batchNo: string;
  expiryDate: string;
}

interface RowErrors {
  stock?: string;
  price?: string;
  expiry?: string;
}

const priceText = (line: InventoryLine) => (line.unitPriceOverride !== undefined ? String(line.unitPriceOverride) : "");

export function InventoryScreen() {
  // The last answer (kept by the API client) shows at once while a fresh one loads.
  const cached = peekCached<InventoryResponse>("/inventory?variants=1");
  const [data, setData] = useState<{ status: "loading" | "ok" | "error"; res: InventoryResponse | null; error: string | null }>({
    status: cached ? "ok" : "loading",
    res: cached ?? null,
    error: null,
  });
  const [lines, setLines] = useState<InventoryLine[]>(cached?.items ?? []);
  const [variants, setVariants] = useState<Record<string, VariantView[]>>(cached?.variants ?? {});
  const [mode, setMode] = useState<Mode>("edit");
  const [edits, setEdits] = useState<Record<string, RowEdit>>({});
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [catalogue, setCatalogue] = useState<Map<string, CatalogueProduct>>(new Map());
  const [onlyLow, setOnlyLow] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<{ tone: "success" | "error"; text: string; extra?: string[] } | null>(null);

  const load = useCallback(async () => {
    setData((d) => ({ ...d, status: "loading", error: null }));
    try {
      const res = await fetchInventory();
      setLines(res.items);
      setVariants(res.variants ?? {});
      setEdits({});
      setErrors({});
      setData({ status: "ok", res, error: null });
    } catch (err) {
      setData((d) => ({ status: "error", res: d.res, error: messageFor(err) }));
    }
  }, []);

  // Loaded when the screen opens; stock is not polled.
  useEffect(() => {
    void load();
    // The catalogue only adds names and pictures; if it cannot be read, product ids show instead.
    fetchCatalogue()
      .then((list) => setCatalogue(new Map(list.map((p) => [p.id, p]))))
      .catch(() => undefined);
  }, [load]);

  const productLines = useMemo(() => lines.filter((l) => l.variantId === null), [lines]);
  const optionLines = useMemo(() => lines.filter((l) => l.variantId !== null), [lines]);

  const editFor = (line: InventoryLine): RowEdit =>
    edits[line.productId] ?? { stock: String(line.stock), isAvailable: line.isAvailable, price: priceText(line), batchNo: line.batchNo ?? "", expiryDate: line.expiryDate ?? "" };
  // Count mode only tracks stock; edit mode tracks stock, availability and the store price.
  const dirtyIds = productLines.filter((line) => {
    const e = edits[line.productId];
    if (!e) return false;
    if (mode === "count") return e.stock !== String(line.stock);
    return (
      e.stock !== String(line.stock) ||
      e.isAvailable !== line.isAvailable ||
      e.price !== priceText(line) ||
      e.batchNo !== (line.batchNo ?? "") ||
      e.expiryDate !== (line.expiryDate ?? "")
    );
  });

  const warn = shouldWarnOnLeave(dirtyIds.length, busy);
  // Browser close, refresh or address change, and clicks on in-app links, ask before dropping unsaved edits.
  useEffect(() => {
    if (!warn) return;
    const onBeforeUnload = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    const onClick = (ev: MouseEvent) => {
      const a = (ev.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
      if (!window.confirm(UNSAVED_MESSAGE)) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [warn]);

  function setEdit(line: InventoryLine, patch: Partial<RowEdit>) {
    setEdits((prev) => ({ ...prev, [line.productId]: { ...editFor(line), ...patch } }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[line.productId];
      return next;
    });
    setSaveMessage(null);
  }

  async function save() {
    setSaveMessage(null);
    if (dirtyIds.length === 0) return;

    // Validate every changed row first. Nothing is sent while any row is wrong.
    const nextErrors: Record<string, RowErrors> = {};
    const items: SaveItem[] = [];
    for (const line of dirtyIds) {
      const e = editFor(line);
      const isCount = mode === "count";
      // A product with options has no store-price field here, so its current price is sent back unchanged (an empty
      // price would clear it). Count mode keeps availability and price exactly as they are.
      const result = checkEdit({
        productId: line.productId,
        stock: e.stock,
        isAvailable: isCount ? line.isAvailable : e.isAvailable,
        price: isCount || hasVariants(line.productId) ? priceText(line) : e.price,
      });
      if (result.ok) {
        if (!isCount) {
          if (!/^(20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))?$/.test(e.expiryDate.trim())) {
            nextErrors[line.productId] = { expiry: "Expiry must look like 2027-03-31." };
            continue;
          }
          result.item.batchNo = e.batchNo.trim();
          result.item.expiryDate = e.expiryDate.trim();
        }
        items.push(result.item);
      }
      else nextErrors[line.productId] = result.errors;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setSaveMessage({ tone: "error", text: "Fix the highlighted rows, then save again. Nothing was saved." });
      return;
    }

    setBusy(true);
    let saved = 0;
    try {
      for (const chunk of chunkForSave(items, SAVE_BATCH_MAX)) {
        const res = await saveInventory(chunk);
        const byId = new Map(res.items.filter((r) => r.variantId === null).map((r) => [r.productId, r]));
        setLines((prev) => prev.map((l) => (l.variantId === null && byId.has(l.productId) ? (byId.get(l.productId) as InventoryLine) : l)));
        setEdits((prev) => {
          const next = { ...prev };
          for (const r of res.items) delete next[r.productId];
          return next;
        });
        saved += chunk.length;
      }
      setSaveMessage({ tone: "success", text: `Saved ${saved} ${saved === 1 ? "product" : "products"}.` });
    } catch (err) {
      const extra =
        isVendorApiError(err) && Array.isArray(err.details.productIds) ? (err.details.productIds as unknown[]).map(String) : undefined;
      setSaveMessage({
        tone: "error",
        text: `${messageFor(err)}${saved ? ` ${saved} ${saved === 1 ? "product was" : "products were"} saved before this.` : ""}`,
        extra,
      });
    } finally {
      setBusy(false);
    }
  }

  function applyBulk() {
    const { rows, bad } = parseBulkPaste(bulkText);
    const byId = new Map(productLines.map((l) => [l.productId, l]));
    const unknown: string[] = [];
    const nextEdits = { ...edits };
    let applied = 0;
    for (const r of rows) {
      const line = byId.get(r.productId);
      if (!line) {
        unknown.push(r.productId);
        continue;
      }
      nextEdits[line.productId] = { ...editFor(line), ...(nextEdits[line.productId] ?? {}), stock: r.stock, ...(r.price && !hasVariants(line.productId) ? { price: r.price } : {}) };
      applied += 1;
    }
    setEdits(nextEdits);
    setBulkNote(
      `${applied} ${applied === 1 ? "line" : "lines"} filled in below${unknown.length ? `; not in your stock list: ${unknown.slice(0, 5).join(", ")}` : ""}${bad.length ? `; could not read line ${bad.slice(0, 5).join(", ")}` : ""}. Check them, then Save changes.`,
    );
    if (applied > 0) setBulkText("");
  }

  const shownLines = productLines.filter((l) => {
    const cat = catalogue.get(l.productId);
    if (query.trim() && !(cat ? matchesCatalogueSearch(cat, query) : l.productId.toLowerCase().includes(query.trim().toLowerCase()))) return false;
    if (category !== "All" && cat?.category !== category) return false;
    if (onlyLow && !isLowStock(l.stock)) return false;
    return true;
  });

  function hasVariants(productId: string): boolean {
    return (variants[productId] ?? []).length > 0;
  }

  if (data.status === "loading" && !data.res) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="Inventory" />
        <Skeleton rows={4} />
      </div>
    );
  }
  if (data.status === "error" && !data.res) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="Inventory" />
        <ErrorState message={data.error ?? ""} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 pb-28">
      <PageHeader
        title="Inventory"
        subtitle={`${productLines.length} ${productLines.length === 1 ? "product" : "products"} in your store`}
        aside={
          <div role="group" aria-label="Mode" className="gp-seg">
            {(["edit", "count"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
                {m === "edit" ? "Edit" : "Count"}
              </button>
            ))}
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Link href="/vendor/inventory/add" className="vw-press inline-flex min-h-[48px] items-center gap-2 rounded-[10px] bg-[#0057FB] px-5 text-[14px] font-semibold text-white">
          <Plus aria-hidden="true" width={16} height={16} />
          Add from catalogue
        </Link>
        <Link href="/vendor/product-requests" className="vw-press inline-flex min-h-[48px] items-center rounded-[10px] border border-[#CBD5E1] bg-white px-5 text-[14px] font-semibold text-[#0057FB]">
          Request a product
        </Link>
      </div>

      {data.status === "error" ? (
        <Notice tone="warning" onRetry={() => void load()}>
          Couldn&apos;t refresh · {data.error}
        </Notice>
      ) : null}
      {mode === "count" ? (
        <p className="text-[14px] text-[#475569]">Enter the number you counted on the shelf, then save all counts together. Availability and store prices are unchanged in this mode.</p>
      ) : (
        <p className="text-[14px] text-[#475569]">Low stock is 3 or fewer. Store prices must not be more than the MRP. Saves are sent in batches of up to {SAVE_BATCH_MAX} products.</p>
      )}

      {productLines.length === 0 ? (
        <EmptyState title="No stock lines yet" body="Your products appear here once they are on your store's inventory." />
      ) : null}

      {productLines.length > 0 ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search products"
              value={query}
              onChange={(ev) => setQuery(ev.target.value)}
              className="min-h-[48px] w-full basis-full rounded-[10px] border border-[#CBD5E1] bg-white px-4 text-[15px] placeholder:text-[#64748B]"
            />
            {catalogue.size > 0 ? (
              <div role="group" aria-label="Category" className="-mx-4 flex basis-full gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                {["All", ...CATALOGUE_CATEGORIES].map((c) => (
                  <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`min-h-[44px] shrink-0 rounded-full px-4 text-[14px] font-semibold ${category === c ? "bg-[#0057FB] text-white" : "border border-[#E2E8F0] bg-white text-[#0F172A]"}`}>
                    {c === "All" ? "All categories" : c}
                  </button>
                ))}
              </div>
            ) : null}
            <button type="button" aria-pressed={onlyLow} onClick={() => setOnlyLow((v) => !v)} className={`min-h-[48px] rounded-full px-4 text-[14px] font-semibold ${onlyLow ? "bg-[#0057FB] text-white" : "border border-[#E2E8F0] bg-white text-[#0F172A]"}`}>
              Low stock only
            </button>
            <button type="button" aria-expanded={bulkOpen} onClick={() => setBulkOpen((v) => !v)} className="min-h-[48px] rounded-full border border-[#E2E8F0] bg-white px-4 text-[14px] font-semibold text-[#0F172A]">
              Bulk paste
            </button>
          </div>
          {bulkOpen ? (
            <Card className="!p-4">
              <label htmlFor="bulk-paste" className="text-[14px] font-semibold text-[#0F172A]">Paste one product per line: id, stock, optional price</label>
              <textarea id="bulk-paste" rows={5} value={bulkText} onChange={(ev) => setBulkText(ev.target.value)} placeholder={"PRODUCT-ID, 12\nPRODUCT-ID, 5, 499"} className="mt-2 w-full rounded-xl border border-[#E2E8F0] p-3 font-mono text-[14px]" />
              <div className="mt-2 flex items-center gap-3">
                <Button onClick={applyBulk} disabled={!bulkText.trim()}>Fill in rows</Button>
                {bulkNote ? <span className="text-[13px] text-[#475569]">{bulkNote}</span> : null}
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}
      {productLines.length > 0 && shownLines.length === 0 ? <EmptyState title="Nothing matches" body="Try another search or turn off Low stock only." /> : null}

      <ul className="flex flex-col gap-3">
        {shownLines.map((line) => {
          const e = editFor(line);
          const err = errors[line.productId] ?? {};
          const parsed = parseStockInput(e.stock);
          const shownStock = parsed.ok ? parsed.value : line.stock;
          const opts = variants[line.productId] ?? [];
          const lineOptions = optionLines.filter((o) => o.productId === line.productId);
          const idBase = `inv-${line.productId}`;
          return (
            <li key={line.productId}>
              <Card className={`!p-4 ${isLowStock(shownStock) ? "!border-[#0057FB]/40 !bg-[#F4F6FA]" : ""}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ProductHead productId={line.productId} product={catalogue.get(line.productId)} note={`Updated ${line.updatedAt ? formatDate(line.updatedAt) : "never"}`} />
                  {isLowStock(shownStock) ? <StatusChip tone="warn">Low stock</StatusChip> : null}
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Field id={`${idBase}-stock`} label="Stock" error={err.stock ?? null} hint={`Whole number, 0 to ${STOCK_MAX.toLocaleString("en-IN")}`}>
                    <StockStepper value={e.stock} onChange={(next) => setEdit(line, { stock: next })}>
                      <TextInput
                        id={`${idBase}-stock`}
                        inputMode="numeric"
                        value={e.stock}
                        onChange={(ev) => setEdit(line, { stock: ev.target.value })}
                        invalid={!!err.stock}
                        error={err.stock ?? null}
                      />
                    </StockStepper>
                  </Field>
                  {mode === "edit" && opts.length === 0 ? (
                    <Field id={`${idBase}-price`} label="Store price (₹)" error={err.price ?? null} hint="Optional. Leave empty to use the catalogue price.">
                      <TextInput
                        id={`${idBase}-price`}
                        inputMode="decimal"
                        value={e.price}
                        onChange={(ev) => setEdit(line, { price: ev.target.value })}
                        invalid={!!err.price}
                        error={err.price ?? null}
                      />
                    </Field>
                  ) : null}
                </div>

                {mode === "edit" ? (
                  <details className="group mt-3 rounded-[12px] border border-[#E4E9F2]" open={!!(e.batchNo || e.expiryDate || err.expiry)}>
                    <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-3.5 text-[14px] font-semibold text-[#0057FB]">
                      Batch and expiry
                      <span aria-hidden="true" className="text-[#64748B] transition-transform group-open:rotate-180">&#9662;</span>
                    </summary>
                    <div className="grid gap-3 px-3.5 pb-3.5 sm:grid-cols-2">
                    <Field id={`${idBase}-batch`} label="Batch (optional)" error={null}>
                      <TextInput id={`${idBase}-batch`} value={e.batchNo} onChange={(ev) => setEdit(line, { batchNo: ev.target.value })} invalid={false} error={null} />
                    </Field>
                    <Field id={`${idBase}-exp`} label="Expiry (optional)" error={err.expiry ?? null} hint="Like 2027-03-31">
                      <TextInput id={`${idBase}-exp`} value={e.expiryDate} onChange={(ev) => setEdit(line, { expiryDate: ev.target.value })} invalid={!!err.expiry} error={err.expiry ?? null} />
                    </Field>
                    </div>
                  </details>
                ) : null}

                {mode === "edit" ? (
                  <label className="mt-3 flex min-h-[48px] cursor-pointer items-center gap-3 text-[15px] text-[#0F172A]">
                    <input type="checkbox" className="h-5 w-5" checked={e.isAvailable} onChange={(ev) => setEdit(line, { isAvailable: ev.target.checked })} />
                    Available to customers
                  </label>
                ) : null}

                {opts.length > 0 ? (
                  <div className="mt-4 border-t border-[#E2E8F0] pt-3">
                    <p className="text-[13px] font-semibold text-[#475569]">Options (read-only, set by the GlowVai catalogue)</p>
                    <ul className="mt-2 flex flex-col gap-2">
                      {opts.map((v) => {
                        const own = lineOptions.find((o) => o.variantId === v.id);
                        return (
                          <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#0F172A]">
                            <span>{v.label}</span>
                            <span className="text-[#475569]">
                              {own ? `${own.stock} in stock${own.isAvailable ? "" : ", not available"}` : "No stock line yet"}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>

      {saveMessage ? (
        <Notice tone={saveMessage.tone === "success" ? "success" : "error"}>
          {saveMessage.text}
          {saveMessage.extra && saveMessage.extra.length ? <span className="block">Not on sale on GlowVai: {saveMessage.extra.join(", ")}</span> : null}
        </Notice>
      ) : null}

      <div className="fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-20 border-t border-[#E4E9F2] bg-white px-4 py-2.5 lg:bottom-0">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <span className="text-[14px] text-[#475569]">
            {dirtyIds.length === 0 ? "No changes" : `${dirtyIds.length} unsaved ${dirtyIds.length === 1 ? "change" : "changes"}`}
          </span>
          <Button
            loading={busy}
            disabled={!canSave(dirtyIds.length, busy)}
            aria-label={mode === "count" ? "Save counts" : "Save stock changes"}
            onClick={() => void save()}
          >
            {mode === "count" ? "Save counts" : "Save changes"}
          </Button>
        </div>
      </div>
    </div>
  );
}

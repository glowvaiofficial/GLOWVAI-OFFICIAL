"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, ChefHat, PackageCheck, type LucideProps } from "lucide-react";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { Button } from "@/components/vendor-web/ui/Button";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { setVendorMe, useVendorMe } from "@/lib/vendor-web/session";
import { fetchInventory, setOnline } from "@/lib/vendor-web/ops/api";
import { messageFor, storeStateCopy } from "@/lib/vendor-web/ops/copy";
import { tabCounts } from "@/lib/vendor-web/ops/merge";
import { isLowStock } from "@/lib/vendor-web/ops/inventory";
import { formatRupees, istDayStart } from "@/lib/vendor-web/ops/time";
import { useOrders } from "./OrdersProvider";

interface LowStockState {
  status: "loading" | "ok" | "error";
  count: number;
  error: string | null;
}

export function HomeScreen() {
  const { me, refresh: refreshMe, loading: meLoading, error: meError } = useVendorMe();
  const { book, loaded, error: ordersError, loading: ordersLoading, refresh: refreshOrders } = useOrders();
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [lowStock, setLowStock] = useState<LowStockState>({ status: "loading", count: 0, error: null });

  const loadLowStock = useCallback(async () => {
    setLowStock((s) => ({ ...s, status: "loading", error: null }));
    try {
      const res = await fetchInventory();
      setLowStock({ status: "ok", count: res.items.filter((l) => isLowStock(l.stock)).length, error: null });
    } catch (err) {
      setLowStock({ status: "error", count: 0, error: messageFor(err) });
    }
  }, []);

  // Loaded once when the screen opens. Stock is not polled.
  useEffect(() => {
    void loadLowStock();
  }, [loadLowStock]);

  if (meLoading && !me) return <Skeleton lines={4} />;
  if (!me) {
    return (
      <Notice tone="error" title="We could not load your store" onRetry={() => void refreshMe()} retrying={meLoading}>
        {meError ?? "Please try again."}
      </Notice>
    );
  }

  const online = me.isOnline === true;
  const canGoOnline = me.canOperate === true;
  const copy = storeStateCopy(me.state);

  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState("Short break");

  async function toggleOnline() {
    if (!me) return;
    setSwitchBusy(true);
    setSwitchError(null);
    try {
      const res = await setOnline(!online, online ? (pauseReason === "Other" ? "Closed by the store" : pauseReason) : undefined);
      setPauseOpen(false);
      setVendorMe({ ...me, isOnline: res.isOnline, lastSeenAt: res.lastSeenAt });
    } catch (err) {
      setSwitchError(messageFor(err));
    } finally {
      setSwitchBusy(false);
    }
  }

  const counts = tabCounts(book);
  const dayStart = istDayStart(Date.now());
  const today = Object.values(book).filter((o) => !o.isOffer && !o.cancelled && o.placedAt >= dayStart);
  const todayValue = today.reduce((sum, o) => sum + o.itemsValue, 0);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Home" subtitle={me.application?.storeName ? `${me.application.storeName} at a glance` : undefined} />

      <Card title={copy.title} description={copy.body}>
        {me.reason ? <p className="mb-3 text-[14px] text-ink-muted">{me.reason}</p> : null}
        <div className="flex flex-wrap items-center gap-4">
          <StatusChip tone={online ? "ok" : "neutral"}>{online ? "Online" : "Offline"}</StatusChip>
          <Button
            variant={online ? "secondary" : "primary"}
            loading={switchBusy}
            disabled={!me || (!online && !canGoOnline)}
            onClick={() => (online && !pauseOpen ? setPauseOpen(true) : void toggleOnline())}
            role="switch"
            aria-checked={online}
            aria-label={online ? "Store is online. Go offline" : "Store is offline. Go online"}
          >
            {online ? "Go offline" : "Go online"}
          </Button>
        </div>
        {online && pauseOpen ? (
          <div className="mt-3 flex flex-col gap-2">
            <label htmlFor="pause-reason" className="text-[14px] font-semibold text-ink">Why are you closing the store?</label>
            <select id="pause-reason" value={pauseReason} onChange={(e) => setPauseReason(e.target.value)} className="min-h-[48px] rounded-xl border border-[#0B1B3F]/[0.09] bg-white px-3 text-[15px]">
              {["Short break", "Out of stock", "Closing for the day", "Holiday", "Other"].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setPauseOpen(false)}>Stay online</Button>
              <Button loading={switchBusy} onClick={() => void toggleOnline()}>Confirm, go offline</Button>
            </div>
          </div>
        ) : null}
        {!online && !canGoOnline ? (
          <p className="mt-3 text-[14px] text-ink-muted">You can go online once GlowVai has approved and activated your store.</p>
        ) : null}
        {online ? <p className="mt-3 text-[14px] text-ink-muted">Stay on this page to keep receiving offers. Offers stop when the tab is in the background.</p> : null}
        {switchError ? (
          <div className="mt-3">
            <Notice tone="error">{switchError}</Notice>
          </div>
        ) : null}
        {meError ? (
          <div className="mt-3">
            <Notice tone="warning" onRetry={() => void refreshMe()} retrying={meLoading}>
              {meError}
            </Notice>
          </div>
        ) : null}
      </Card>

      <section aria-labelledby="home-orders" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <h2 id="home-orders" className="sr-only">
          Orders
        </h2>
        {!loaded && !ordersError ? (
          <div className="sm:col-span-3">
            <Skeleton lines={2} />
          </div>
        ) : null}
        {loaded || ordersError ? (
          <>
            {ordersError ? (
              <div className="sm:col-span-3">
                <Notice tone="warning" onRetry={refreshOrders} retrying={ordersLoading}>
                  Couldn&apos;t refresh · {ordersError}
                </Notice>
              </div>
            ) : null}
            {loaded ? (
              <>
                <CountCard icon={BellRing} label="Offers" value={counts.offers} href="/vendor/orders" hint={online ? "Waiting for your answer" : "Go online to see offers"} />
                <CountCard icon={ChefHat} label="Preparing" value={counts.preparing} href="/vendor/orders" hint="Accepted, not packed yet" />
                <CountCard icon={PackageCheck} label="Packed" value={counts.packed} href="/vendor/orders" hint="Packed, waiting for pickup" />
                <Card title="Today" className="sm:col-span-3">
                  <p className="text-[15px] text-ink">
                    {today.length} {today.length === 1 ? "order" : "orders"} · {formatRupees(todayValue)} in items
                  </p>
                  <p className="mt-1 text-[13px] text-ink-muted">Order value, not your earnings. Counts only your real orders.</p>
                </Card>
              </>
            ) : null}
          </>
        ) : null}
      </section>

      <Card title="Low stock">
        {lowStock.status === "loading" ? <Skeleton lines={1} /> : null}
        {lowStock.status === "error" ? (
          <Notice tone="warning" onRetry={() => void loadLowStock()} retrying={false}>
            Couldn&apos;t load stock. {lowStock.error}
          </Notice>
        ) : null}
        {lowStock.status === "ok" ? (
          <p className="text-[15px] text-ink">
            {lowStock.count === 0 ? "No stock lines at 3 or fewer." : `${lowStock.count} stock ${lowStock.count === 1 ? "line" : "lines"} at 3 or fewer.`}{" "}
            <Link href="/vendor/inventory" className="font-semibold text-[#0057FB]">
              Open inventory
            </Link>
          </p>
        ) : null}
      </Card>

      {ordersLoading ? <span className="sr-only">Refreshing orders</span> : null}
    </div>
  );
}

function CountCard({ label, value, href, hint, icon: Icon }: { label: string; value: number; href: string; hint: string; icon: React.ComponentType<LucideProps> }) {
  return (
    <Link href={href} className="vw-row-link vw-card flex items-center gap-4 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white p-5 sm:flex-col sm:items-start sm:gap-3">
      <span aria-hidden="true" className="gv-ring-soft grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#F1F6FF] text-[#0057FB]">
        <Icon width={20} height={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[#4F5B76]">{label}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-[#4F5B76]">{hint}</p>
      </div>
      <p className="text-[40px] font-semibold leading-none tracking-[-0.02em] text-[#0057FB]">{value}</p>
    </Link>
  );
}

"use client";

import { useState } from "react";
import { ArrowLeftRight, BarChart3, FileText, WalletCards } from "lucide-react";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { ErrorState } from "@/components/vendor-web/ui/ErrorState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { LinkRow, RowGroup, SectionLabel } from "@/components/vendor-web/ui/Rows";
import { fetchAnalytics, fetchPayouts } from "@/lib/vendor-web/ops/api";
import { useSwr } from "@/lib/vendor-web/ops/swr";
import { countLabel, formatMoney } from "@/lib/vendor-web/ops/time";
import { EarningsBuckets } from "./PayoutsScreen";

// Net earnings come from the payout ledger (delivered orders after the admin's commission rate); order value is shown separately.
export function EarningsScreen() {
  const ledger = useSwr("/payouts", fetchPayouts);
  const value = useSwr("/analytics?days=30", () => fetchAnalytics(30));
  const [range, setRange] = useState<"daily" | "weekly">("daily");

  const led = ledger.data;
  const sum = led?.summary;
  const buckets = range === "daily" ? led?.daily ?? [] : led?.weekly ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Earnings" subtitle="Net of the GlowVai commission, from delivered orders" />

      {ledger.status === "error" && !led ? (
        <ErrorState message={ledger.error ?? ""} onRetry={ledger.reload} retrying={ledger.refreshing} />
      ) : (
        <section className="gp-hero p-5" aria-live="polite">
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/80">
            {sum?.netEarnings != null && sum.commissionPercent != null ? `Net earnings (${100 - sum.commissionPercent}%)` : "Net earnings"}
          </p>
          {!sum ? (
            <div className="mt-3" role="status">
              <span className="sr-only">Loading</span>
              <div aria-hidden="true" className="h-10 w-48 animate-pulse rounded-[10px] bg-white/25" />
              <div aria-hidden="true" className="mt-3 h-4 w-64 max-w-full animate-pulse rounded-full bg-white/20" />
            </div>
          ) : (
            <>
              <p className="mt-1.5 text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums" data-testid="earnings-net">
                {sum.netEarnings === null ? "Not set up" : formatMoney(sum.netEarnings)}
              </p>
              <p className="mt-2 text-[13px] text-white/85">
                {sum.netEarnings === null
                  ? "No commission rate set yet. Nothing is estimated."
                  : `${countLabel(sum.deliveredOrders, "delivered order")}, net of ${sum.commissionPercent}% commission`}
              </p>
              {sum.netEarnings !== null ? (
                <div className="gp-hero-strip mt-4" style={{ ["--gp-cols" as string]: 2 }}>
                  <div>
                    <small>Balance due</small>
                    <b>{formatMoney(sum.balanceDue ?? 0)}</b>
                  </div>
                  <div>
                    <small>Order value</small>
                    <b>{formatMoney(sum.gross)}</b>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      )}
      {led && ledger.error ? (
        <Notice tone="warning" onRetry={ledger.reload} retrying={ledger.refreshing}>
          Showing your last saved figures. {ledger.error}
        </Notice>
      ) : null}

      {led || ledger.status === "loading" ? (
        <section className="flex flex-col gap-3" aria-labelledby="ledger-h">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="ledger-h" className="text-[16px] font-bold">Earnings ledger</h2>
            <div role="group" aria-label="Ledger range" className="gp-seg">
              {(["daily", "weekly"] as const).map((r) => (
                <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>
                  {r === "daily" ? "Daily" : "Weekly"}
                </button>
              ))}
            </div>
          </div>
          {!led ? <Skeleton lines={2} /> : null}
          {led && buckets.length === 0 ? (
            <EmptyState icon={WalletCards} title="No delivered orders in this period yet" body="Earnings are counted once orders are delivered." />
          ) : null}
          {led && buckets.length > 0 ? (
            <Card>
              <EarningsBuckets title={range === "daily" ? "Last 14 days, net earnings" : "Last 8 weeks, net earnings"} rows={buckets} />
            </Card>
          ) : null}
        </section>
      ) : null}

      {ledger.status === "error" && !led ? null : (
      <Card title="Order value, last 30 days">
        {value.status === "loading" ? <Skeleton lines={1} /> : null}
        {value.status === "error" && !value.data ? (
          <Notice tone="error" onRetry={value.reload} retrying={value.refreshing}>
            {value.error}
          </Notice>
        ) : null}
        {value.data ? (
          <>
            <p className="text-[24px] font-bold tabular-nums text-[#0F172A]">{formatMoney(value.data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#475569]">Order value, not your earnings</p>
            {value.data.bounds.truncated ? <p className="mt-1 text-[13px] text-[#475569]">Based on the latest 500 orders</p> : null}
          </>
        ) : null}
      </Card>
      )}

      <SectionLabel>Payouts and statements</SectionLabel>
      <RowGroup>
        <LinkRow href="/vendor/payouts" label="Settlements" icon={ArrowLeftRight} detail="Paid, pending and balance due" />
        <LinkRow href="/vendor/analytics" label="Analytics" icon={BarChart3} detail="Orders per day, items sold" />
        <LinkRow href="/vendor/earnings/tax-documents" label="Tax documents" icon={FileText} detail="Statements and invoices" />
      </RowGroup>
    </div>
  );
}

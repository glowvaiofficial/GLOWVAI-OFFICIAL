"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, FileText, Wallet } from "lucide-react";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { LinkRow, RowGroup, SectionLabel } from "@/components/vendor-web/ui/Rows";
import { fetchAnalytics, fetchPayouts } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { formatRupees } from "@/lib/vendor-web/ops/time";
import type { LedgerResult } from "@/lib/vendor-web/ops/ledgerTypes";
import type { AnalyticsResult } from "@/lib/vendor-web/ops/types";
import { EarningsBuckets } from "./PayoutsScreen";

// Net earnings come from the payout ledger (delivered orders after the admin's commission rate); order value is shown separately.
export function EarningsScreen() {
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; data: AnalyticsResult | null; error: string | null }>({
    status: "loading",
    data: null,
    error: null,
  });
  const [ledger, setLedger] = useState<LedgerResult | null>(null);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [range, setRange] = useState<"daily" | "weekly">("daily");

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading", error: null }));
    try {
      const data = await fetchAnalytics(30);
      setState({ status: "ok", data, error: null });
    } catch (err) {
      setState((s) => ({ ...s, status: "error", error: messageFor(err) }));
    }
  }, []);

  const loadLedger = useCallback(() => {
    setLedgerError(null);
    fetchPayouts()
      .then(setLedger)
      .catch((err) => setLedgerError(messageFor(err)));
  }, []);

  useEffect(() => {
    void load();
    loadLedger();
  }, [load, loadLedger]);

  const sum = ledger?.summary;
  const buckets = range === "daily" ? ledger?.daily ?? [] : ledger?.weekly ?? [];

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Earnings</h1>

      <section className="vw-brand relative overflow-hidden rounded-[28px] p-6 text-white sm:p-8">
        <span aria-hidden="true" className="vw-ring-a pointer-events-none absolute -right-16 -top-20 h-[240px] w-[240px] rounded-full border border-white/25" />
        <span aria-hidden="true" className="pointer-events-none absolute -right-4 -top-8 h-[120px] w-[120px] rounded-full border-2 border-white/30" />
        <p className="relative flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-white/80">
          <Wallet aria-hidden="true" width={16} height={16} />
          Your earnings
        </p>
        {ledgerError && !ledger ? (
          <div className="relative mt-3">
            <Notice tone="error" onRetry={loadLedger} retrying={false}>
              {ledgerError}
            </Notice>
          </div>
        ) : !sum ? (
          <p className="relative mt-3 text-[18px] text-white/90">Loading your earnings...</p>
        ) : (
          <>
            <p className="relative mt-2 text-[40px] font-semibold leading-none tracking-[-0.02em] tabular-nums sm:text-[48px]" data-testid="earnings-net">
              {sum.netEarnings === null ? "Not set up yet" : formatRupees(sum.netEarnings)}
            </p>
            <p className="relative mt-3 max-w-xl text-[14px] leading-relaxed text-white/85">
              {sum.netEarnings === null
                ? "GlowVai has not set a commission rate yet, so earnings cannot be worked out. Nothing is estimated."
                : `Net of ${sum.commissionPercent}% commission on ${sum.deliveredOrders} delivered orders. Balance due ${formatRupees(sum.balanceDue ?? 0)}.`}
            </p>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="ledger-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ledger-h" className="text-[17px] font-semibold text-[#0B1B3F]">Earnings ledger</h2>
          <div role="group" aria-label="Ledger range" className="flex gap-2">
            {(["daily", "weekly"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`min-h-[48px] rounded-full px-5 text-[14px] font-semibold ${range === r ? "bg-[#0057FB] text-white" : "border border-[#0B1B3F]/[0.09] bg-white text-[#0B1B3F]"}`}
              >
                {r === "daily" ? "Daily" : "Weekly"}
              </button>
            ))}
          </div>
        </div>
        <Card>
          {!ledger && !ledgerError ? <Skeleton lines={2} /> : null}
          {ledger && buckets.length === 0 ? <p className="text-[15px] text-[#4F5B76]">No delivered orders in this period yet. Earnings are counted once orders are delivered.</p> : null}
          {ledger && buckets.length > 0 ? <EarningsBuckets title={range === "daily" ? "Last 14 days, net earnings" : "Last 8 weeks, net earnings"} rows={buckets} /> : null}
        </Card>
      </section>

      <Card title="Order value, last 30 days">
        {state.status === "loading" ? <Skeleton lines={1} /> : null}
        {state.status === "error" ? (
          <Notice tone="error" onRetry={() => void load()} retrying={false}>
            {state.error}
          </Notice>
        ) : null}
        {state.status === "ok" && state.data ? (
          <>
            <p className="text-[24px] font-semibold tabular-nums text-[#0B1B3F]">{formatRupees(state.data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#4F5B76]">Order value, not your earnings</p>
            {state.data.bounds.truncated ? <p className="mt-1 text-[13px] text-[#4F5B76]">Based on the latest 500 orders</p> : null}
          </>
        ) : null}
      </Card>

      <SectionLabel>Payouts and statements</SectionLabel>
      <RowGroup>
        <LinkRow href="/vendor/payouts" label="Settlements" icon={ArrowLeftRight} detail="Paid, pending and balance due" />
        <LinkRow href="/vendor/earnings/tax-documents" label="Tax documents" icon={FileText} detail="Statements and invoices" />
      </RowGroup>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, FileText } from "lucide-react";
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
      <h1 className="text-[22px] font-bold tracking-[-0.02em] sm:text-[26px]">Earnings</h1>

      <section className="gp-hero p-5">
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/80">
          {sum?.netEarnings != null && sum.commissionPercent != null ? `Net earnings (${100 - sum.commissionPercent}%)` : "Net earnings"}
        </p>
        {ledgerError && !ledger ? (
          <div className="mt-3">
            <Notice tone="error" onRetry={loadLedger} retrying={false}>
              {ledgerError}
            </Notice>
          </div>
        ) : !sum ? (
          <p className="mt-3 text-[16px] text-white/90">Loading...</p>
        ) : (
          <>
            <p className="mt-1.5 text-[40px] font-bold leading-none tracking-[-0.03em] tabular-nums" data-testid="earnings-net">
              {sum.netEarnings === null ? "Not set up" : formatRupees(sum.netEarnings).replace(/\.00$/, "")}
            </p>
            <p className="mt-2 text-[13px] text-white/85">
              {sum.netEarnings === null
                ? "No commission rate set yet. Nothing is estimated."
                : `${sum.deliveredOrders} delivered orders, net of ${sum.commissionPercent}% commission`}
            </p>
            {sum.netEarnings !== null ? (
              <div className="gp-hero-strip mt-4" style={{ ["--gp-cols" as string]: 2 }}>
                <div>
                  <small>Balance due</small>
                  <b>{formatRupees(sum.balanceDue ?? 0).replace(/\.00$/, "")}</b>
                </div>
                <div>
                  <small>Order value</small>
                  <b>{formatRupees(sum.gross).replace(/\.00$/, "")}</b>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="ledger-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ledger-h" className="text-[16px] font-bold">Earnings ledger</h2>
          <div role="group" aria-label="Ledger range" className="gp-seg">
            {(["daily", "weekly"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {r === "daily" ? "Daily" : "Weekly"}
              </button>
            ))}
          </div>
        </div>
        <Card>
          {!ledger && !ledgerError ? <Skeleton lines={2} /> : null}
          {ledger && buckets.length === 0 ? <p className="text-[15px] text-[#475569]">No delivered orders in this period yet. Earnings are counted once orders are delivered.</p> : null}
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
            <p className="text-[24px] font-semibold tabular-nums text-[#0F172A]">{formatRupees(state.data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#475569]">Order value, not your earnings</p>
            {state.data.bounds.truncated ? <p className="mt-1 text-[13px] text-[#475569]">Based on the latest 500 orders</p> : null}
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

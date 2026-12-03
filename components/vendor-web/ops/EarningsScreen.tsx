"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { fetchAnalytics, fetchPayouts } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { formatRupees } from "@/lib/vendor-web/ops/time";
import type { LedgerResult } from "@/lib/vendor-web/ops/ledgerTypes";
import type { AnalyticsResult } from "@/lib/vendor-web/ops/types";

// Net earnings come from the payout ledger (delivered orders after the admin's commission rate); order value is shown separately.
export function EarningsScreen() {
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; data: AnalyticsResult | null; error: string | null }>({
    status: "loading",
    data: null,
    error: null,
  });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading", error: null }));
    try {
      const data = await fetchAnalytics(30);
      setState({ status: "ok", data, error: null });
    } catch (err) {
      setState((s) => ({ ...s, status: "error", error: messageFor(err) }));
    }
  }, []);

  const [ledger, setLedger] = useState<LedgerResult | null>(null);
  useEffect(() => {
    void load();
    fetchPayouts().then(setLedger).catch(() => setLedger(null));
  }, [load]);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Earnings</h1>

      <Card title="Your earnings and payouts">
        {ledger ? (
          <>
            <p className="text-[24px] font-semibold text-[#0B1B3F]" data-testid="earnings-net">
              {ledger.summary.netEarnings === null ? "Not set up yet" : formatRupees(ledger.summary.netEarnings)}
            </p>
            <p className="mt-1 text-[14px] text-[#4F5B76]">
              {ledger.summary.netEarnings === null
                ? "GlowVai has not set a commission rate yet."
                : `Net of ${ledger.summary.commissionPercent}% commission on ${ledger.summary.deliveredOrders} delivered orders. Balance due ${formatRupees(ledger.summary.balanceDue ?? 0)}.`}
            </p>
          </>
        ) : (
          <p className="text-[15px] text-[#0B1B3F]">Loading your earnings...</p>
        )}
        <a href="/vendor/payouts" className="mt-3 inline-flex min-h-[48px] items-center font-semibold text-[#0057FB]">See payouts and settlements</a>
      </Card>

      <Card title="Order value, last 30 days">
        {state.status === "loading" ? <Skeleton lines={1} /> : null}
        {state.status === "error" ? (
          <Notice tone="error" onRetry={() => void load()} retrying={false}>
            {state.error}
          </Notice>
        ) : null}
        {state.status === "ok" && state.data ? (
          <>
            <p className="text-[24px] font-semibold text-[#0B1B3F]">{formatRupees(state.data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#4F5B76]">Order value, not your earnings</p>
            {state.data.bounds.truncated ? <p className="mt-1 text-[13px] text-[#4F5B76]">Based on the latest 500 orders</p> : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}

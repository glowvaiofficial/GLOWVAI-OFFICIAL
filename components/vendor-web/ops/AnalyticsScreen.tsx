"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { ErrorState } from "@/components/vendor-web/ui/ErrorState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { fetchAnalytics } from "@/lib/vendor-web/ops/api";
import { TRUNCATED_NOTE, barPercent, busiestDay, summaryRows } from "@/lib/vendor-web/ops/analytics";
import { useSwr } from "@/lib/vendor-web/ops/swr";
import { countLabel, formatDate, formatMoney, formatSeconds } from "@/lib/vendor-web/ops/time";
import type { AnalyticsResult } from "@/lib/vendor-web/ops/types";

type Days = 7 | 30;

export function AnalyticsScreen() {
  const [days, setDays] = useState<Days>(7);
  const { data, status, error, refreshing, reload } = useSwr(`/analytics?days=${days}`, () => fetchAnalytics(days));

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/vendor/earnings" label="Earnings" />
      <PageHeader
        title="Analytics"
        subtitle="Orders your store accepted and declined"
        aside={
          <div role="group" aria-label="Period" className="gp-seg">
            {([7, 30] as const).map((d) => (
              <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>
                {d} days
              </button>
            ))}
          </div>
        }
      />

      {status === "loading" ? <Skeleton lines={4} /> : null}
      {status === "error" && !data ? <ErrorState message={error ?? ""} onRetry={reload} retrying={refreshing} /> : null}
      {data && error ? (
        <Notice tone="warning" onRetry={reload} retrying={refreshing}>
          Showing your last saved figures. {error}
        </Notice>
      ) : null}

      {data ? (
        <>
          {data.bounds.truncated ? <Notice tone="info">{TRUNCATED_NOTE}</Notice> : null}

          {data.totals.orders === 0 ? (
            <EmptyState icon={BarChart3} title={`No orders in the last ${days} days`} body="Orders your store accepts or declines show here." />
          ) : null}

          <Card title="Summary">
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {summaryRows(data, formatMoney, formatSeconds).map((row) => (
                <div key={row.label} className="rounded-[12px] bg-[#EEF3FF] p-4">
                  <dt className="text-[13px] text-[#44506B]">{row.label}</dt>
                  <dd className="mt-0.5 text-[18px] font-bold tabular-nums text-[#10182C]">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-[#44506B]">Fulfilment is orders packed or later, out of orders that have settled (packed or cancelled).</p>
          </Card>

          <Card title="Orders per day">
            <OrdersPerDay data={data} />
          </Card>

          <Card title="Items sold" description="Top 10 by quantity">
            {data.itemsSold.length === 0 ? (
              <p className="text-[14px] text-[#44506B]">No items sold in this period.</p>
            ) : (
              <ol className="flex flex-col divide-y divide-[#E2E7F0]">
                {data.itemsSold.map((item) => (
                  <li key={item.productId} className="flex items-center justify-between gap-3 py-2.5 text-[15px] text-[#10182C] first:pt-0 last:pb-0">
                    <span className="min-w-0">{item.title}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{item.quantity}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title="Order value">
            <p className="text-[24px] font-bold tabular-nums text-[#10182C]">{formatMoney(data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#44506B]">Order value, not your earnings</p>
            <p className="mt-1 text-[13px] text-[#44506B]">From {countLabel(data.orderValue.orderCount, "order")}.</p>
          </Card>
        </>
      ) : null}
    </div>
  );
}

function OrdersPerDay({ data }: { data: AnalyticsResult }) {
  const max = busiestDay(data);
  const day = (iso: string) => formatDate(Date.parse(`${iso}T12:00:00+05:30`)) || iso;
  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2" aria-label="Orders per day, as bars">
        {data.ordersPerDay.map((row) => (
          <li key={row.date} aria-hidden="true" className="grid grid-cols-[92px_1fr_32px] items-center gap-3 text-[13px] text-[#10182C]">
            <span className="whitespace-nowrap text-[#44506B]">{day(row.date)}</span>
            <span className="h-3 rounded-full bg-[#ECEEF2]">
              <span className="block h-3 rounded-full bg-[#0057FB]" style={{ width: `${barPercent(row.orders, max)}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{row.orders}</span>
          </li>
        ))}
      </ul>
      <div className="gp-scroll" role="region" aria-label="Orders per day table" tabIndex={0}>
        <table className="gp-table">
          <caption className="sr-only">Orders per day</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" className="!text-right">Orders</th>
              <th scope="col" className="!text-right">Accepted</th>
              <th scope="col" className="!text-right">Declined</th>
            </tr>
          </thead>
          <tbody>
            {data.ordersPerDay.map((row) => (
              <tr key={row.date}>
                <th scope="row" className="font-normal">{day(row.date)}</th>
                <td className="text-right tabular-nums">{row.orders}</td>
                <td className="text-right tabular-nums">{row.accepted}</td>
                <td className="text-right tabular-nums">{row.declined}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

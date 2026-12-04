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
                  <dt className="text-[13px] text-[#475569]">{row.label}</dt>
                  <dd className="mt-0.5 text-[18px] font-bold tabular-nums text-[#0F172A]">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-[13px] text-[#475569]">Fulfilment is orders packed or later, out of orders that have settled (packed or cancelled).</p>
          </Card>

          <Card title="Orders per day">
            <OrdersPerDay data={data} />
          </Card>

          <Card title="Items sold" description="Top 10 by quantity">
            {data.itemsSold.length === 0 ? (
              <p className="text-[14px] text-[#475569]">No items sold in this period.</p>
            ) : (
              <ol className="flex flex-col divide-y divide-[#E4E9F2]">
                {data.itemsSold.map((item) => (
                  <li key={item.productId} className="flex items-center justify-between gap-3 py-2.5 text-[15px] text-[#0F172A] first:pt-0 last:pb-0">
                    <span className="min-w-0">{item.title}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{item.quantity}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card title="Order value">
            <p className="text-[24px] font-bold tabular-nums text-[#0F172A]">{formatMoney(data.orderValue.amount)}</p>
            <p className="mt-1 text-[14px] text-[#475569]">Order value, not your earnings</p>
            <p className="mt-1 text-[13px] text-[#475569]">From {countLabel(data.orderValue.orderCount, "order")}.</p>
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
          <li key={row.date} aria-hidden="true" className="grid grid-cols-[92px_1fr_32px] items-center gap-3 text-[13px] text-[#0F172A]">
            <span className="whitespace-nowrap text-[#475569]">{day(row.date)}</span>
            <span className="h-3 rounded-full bg-[#ECEEF2]">
              <span className="block h-3 rounded-full bg-[#0057FB]" style={{ width: `${barPercent(row.orders, max)}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{row.orders}</span>
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[14px] text-[#0F172A]">
          <caption className="sr-only">Orders per day</caption>
          <thead>
            <tr className="border-b border-[#E4E9F2] text-[#475569]">
              <th scope="col" className="py-2 font-medium">Date</th>
              <th scope="col" className="py-2 text-right font-medium">Orders</th>
              <th scope="col" className="py-2 text-right font-medium">Accepted</th>
              <th scope="col" className="py-2 text-right font-medium">Declined</th>
            </tr>
          </thead>
          <tbody>
            {data.ordersPerDay.map((row) => (
              <tr key={row.date} className="border-b border-[#EEF1F7]">
                <th scope="row" className="whitespace-nowrap py-2 font-normal">{day(row.date)}</th>
                <td className="py-2 text-right tabular-nums">{row.orders}</td>
                <td className="py-2 text-right tabular-nums">{row.accepted}</td>
                <td className="py-2 text-right tabular-nums">{row.declined}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

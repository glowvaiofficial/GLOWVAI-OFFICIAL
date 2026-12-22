"use client";

import { ReceiptText, WalletCards } from "lucide-react";
import { BackLink } from "@/components/vendor-web/ui/Rows";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { Card, PageHeader } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { ErrorState } from "@/components/vendor-web/ui/ErrorState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { Stat } from "@/components/vendor-web/ui/Stat";
import { fetchPayouts } from "@/lib/vendor-web/ops/api";
import { useSwr } from "@/lib/vendor-web/ops/swr";
import { countLabel, formatDate, formatMoney } from "@/lib/vendor-web/ops/time";

const STATUS_LABEL = { PENDING: "Pending", ON_HOLD: "On hold", RELEASED: "Paid" } as const;
const money = (n: number | null) => (n === null ? "Not set" : formatMoney(n));

export function PayoutsScreen() {
  const { data: d, status, error, refreshing, reload } = useSwr("/payouts", fetchPayouts);

  const tiles = d
    ? [
        { label: "Delivered order value", value: money(d.summary.gross) },
        { label: d.summary.commissionPercent === null ? "Commission" : `Commission (${d.summary.commissionPercent}%)`, value: money(d.summary.commission) },
        { label: "Your earnings", value: money(d.summary.netEarnings) },
        { label: "Paid out", value: money(d.summary.settled) },
        { label: "Balance due", value: money(d.summary.balanceDue) },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <BackLink href="/vendor/earnings" label="Earnings" />
      <PageHeader title="Settlements" subtitle="Paid, pending and balance due" />

      {status === "loading" ? <Skeleton lines={3} /> : null}
      {status === "error" && !d ? <ErrorState message={error ?? ""} onRetry={reload} retrying={refreshing} /> : null}
      {d && error ? (
        <Notice tone="warning" onRetry={reload} retrying={refreshing}>
          Showing your last saved figures. {error}
        </Notice>
      ) : null}

      {d ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {tiles.map((t) => (
              <Stat key={t.label} label={t.label} value={t.value} />
            ))}
          </div>
          {d.summary.commissionPercent === null ? (
            <Notice tone="info">GlowVai has not set a commission rate yet, so earnings and balance cannot be worked out.</Notice>
          ) : null}
          {d.summary.pending > 0 ? <p className="text-[14px] text-[#44506B]">{formatMoney(d.summary.pending)} is in settlements not yet paid.</p> : null}
          {d.bounds.truncated ? <p className="text-[13px] text-[#44506B]">Based on the latest {d.bounds.orderLimit} delivered orders.</p> : null}

          {d.daily && d.daily.length > 0 ? (
            <Card title="Earnings by day and week" description="From delivered orders, after the GlowVai commission.">
              <EarningsBuckets title="Last days" rows={d.daily} />
              <EarningsBuckets title="Weeks starting Monday" rows={d.weekly ?? []} />
            </Card>
          ) : null}

          <Card title="Settlements">
            {d.settlements.length === 0 ? (
              <EmptyState icon={WalletCards} title="No settlements yet" body="Settlements appear here once GlowVai prepares your payout." />
            ) : (
              <div className="gp-scroll" role="region" aria-label="Settlements table" tabIndex={0}>
                <table className="gp-table">
                  <thead>
                    <tr>
                      <th scope="col">Settlement</th>
                      <th scope="col">Period</th>
                      <th scope="col" className="text-right">Net payout</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.settlements.map((s) => (
                      <tr key={s.id}>
                        <td className="tabular-nums text-[#10182C]">{s.id}</td>
                        <td className="text-[#44506B]">{s.period || "-"}</td>
                        <td className="text-right font-semibold tabular-nums text-[#10182C]">{formatMoney(s.netPayout)}</td>
                        <td><StatusChip tone={s.status === "RELEASED" ? "ok" : s.status === "ON_HOLD" ? "bad" : "info"}>{STATUS_LABEL[s.status]}</StatusChip></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Recent delivered orders">
            {d.recentOrders.length === 0 ? (
              <EmptyState icon={ReceiptText} title="No delivered orders yet" body="Earnings are counted from orders once they are delivered." />
            ) : (
              <div className="gp-scroll" role="region" aria-label="Recent delivered orders table" tabIndex={0}>
                <table className="gp-table">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Delivered</th>
                      <th scope="col" className="text-right">Value</th>
                      <th scope="col" className="text-right">Commission</th>
                      <th scope="col" className="text-right">You earn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recentOrders.map((o) => (
                      <tr key={o.orderId}>
                        <td className="tabular-nums text-[#10182C]">{o.orderId}</td>
                        <td className="text-[#44506B]">{o.deliveredAt ? formatDate(o.deliveredAt) : "-"}</td>
                        <td className="text-right tabular-nums text-[#10182C]">{formatMoney(o.gross)}</td>
                        <td className="text-right tabular-nums text-[#44506B]">{money(o.commission)}</td>
                        <td className="text-right font-semibold tabular-nums text-[#10182C]">{money(o.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

export function EarningsBuckets({ title, rows }: { title: string; rows: { key: string; orders: number; gross: number; commission: number | null; net: number | null }[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-4 overflow-x-auto first:mt-0">
      <p className="text-[13px] font-semibold text-[#44506B]">{title}</p>
      <table className="gp-table mt-1">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="tabular-nums text-[#10182C]">{formatBucketKey(r.key)}</td>
              <td className="text-[#44506B]">{countLabel(r.orders, "order")}</td>
              <td className="hidden text-right tabular-nums text-[#44506B] sm:table-cell">{formatMoney(r.gross)}</td>
              <td className="text-right font-semibold tabular-nums text-[#10182C]">{r.net === null ? "-" : formatMoney(r.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "2026-12-03" becomes "3 Dec 2026"; anything else (a period label) is shown as it came. */
function formatBucketKey(key: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? formatDate(Date.parse(`${key}T12:00:00+05:30`)) : key;
}

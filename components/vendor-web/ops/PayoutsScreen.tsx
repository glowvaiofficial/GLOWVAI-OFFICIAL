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
          {d.summary.pending > 0 ? <p className="text-[14px] text-[#475569]">{formatMoney(d.summary.pending)} is in settlements not yet paid.</p> : null}
          {d.bounds.truncated ? <p className="text-[13px] text-[#475569]">Based on the latest {d.bounds.orderLimit} delivered orders.</p> : null}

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
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="text-[#475569]">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Settlement</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Period</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Net payout</th>
                      <th scope="col" className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.settlements.map((s) => (
                      <tr key={s.id} className="border-t border-[#E4E9F2]">
                        <td className="py-2.5 pr-3 tabular-nums text-[#0F172A]">{s.id}</td>
                        <td className="py-2.5 pr-3 text-[#475569]">{s.period || "-"}</td>
                        <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-[#0F172A]">{formatMoney(s.netPayout)}</td>
                        <td className="py-2.5"><StatusChip tone={s.status === "RELEASED" ? "ok" : s.status === "ON_HOLD" ? "bad" : "info"}>{STATUS_LABEL[s.status]}</StatusChip></td>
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-[14px]">
                  <thead className="text-[#475569]">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Order</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Delivered</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Value</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Commission</th>
                      <th scope="col" className="py-2 text-right font-medium">You earn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recentOrders.map((o) => (
                      <tr key={o.orderId} className="border-t border-[#E4E9F2]">
                        <td className="py-2.5 pr-3 tabular-nums text-[#0F172A]">{o.orderId}</td>
                        <td className="whitespace-nowrap py-2.5 pr-3 text-[#475569]">{o.deliveredAt ? formatDate(o.deliveredAt) : "-"}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[#0F172A]">{formatMoney(o.gross)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-[#475569]">{money(o.commission)}</td>
                        <td className="py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{money(o.net)}</td>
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
      <p className="text-[13px] font-semibold text-[#475569]">{title}</p>
      <table className="mt-1 w-full text-left text-[14px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-[#E4E9F2]">
              <td className="whitespace-nowrap py-2.5 pr-3 tabular-nums text-[#0F172A]">{formatBucketKey(r.key)}</td>
              <td className="py-2.5 pr-3 text-[#475569]">{countLabel(r.orders, "order")}</td>
              <td className="hidden py-2.5 pr-3 text-right tabular-nums text-[#475569] sm:table-cell">{formatMoney(r.gross)}</td>
              <td className="py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{r.net === null ? "-" : formatMoney(r.net)}</td>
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

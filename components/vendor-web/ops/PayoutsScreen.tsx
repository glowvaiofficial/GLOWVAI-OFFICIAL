"use client";

import { BackLink } from "@/components/vendor-web/ui/Rows";

import { useCallback, useEffect, useState } from "react";
import { StatusChip } from "@/components/vendor-web/ui/StatusChip";
import { Card } from "@/components/vendor-web/ui/Card";
import { EmptyState } from "@/components/vendor-web/ui/EmptyState";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";
import { fetchPayouts } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import type { LedgerResult } from "@/lib/vendor-web/ops/ledgerTypes";
import { formatRupees } from "@/lib/vendor-web/ops/time";

const STATUS_LABEL = { PENDING: "Pending", ON_HOLD: "On hold", RELEASED: "Paid" } as const;
const money = (n: number | null) => (n === null ? "Not set" : formatRupees(n));

export function PayoutsScreen() {
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; data: LedgerResult | null; error: string | null }>({
    status: "loading",
    data: null,
    error: null,
  });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, status: "loading", error: null }));
    try {
      setState({ status: "ok", data: await fetchPayouts(), error: null });
    } catch (err) {
      setState((s) => ({ ...s, status: "error", error: messageFor(err) }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const d = state.data;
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
    <div className="flex flex-col gap-5">
      <BackLink href="/vendor/earnings" label="Earnings" />
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em] text-[#0B1B3F] sm:text-[30px]">Settlements</h1>

      {state.status === "loading" ? <Skeleton lines={3} /> : null}
      {state.status === "error" ? (
        <Notice tone="error" onRetry={() => void load()} retrying={false}>
          {state.error}
        </Notice>
      ) : null}

      {d ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {tiles.map((t) => (
              <div key={t.label} className="vw-card rounded-[22px] border border-[#0B1B3F]/[0.09] bg-white p-4">
                <p className="text-[13px] text-[#4F5B76]">{t.label}</p>
                <p className="mt-1 text-[20px] font-semibold text-[#0B1B3F]">{t.value}</p>
              </div>
            ))}
          </div>
          {d.summary.commissionPercent === null ? (
            <p className="text-[14px] text-[#4F5B76]">GlowVai has not set a commission rate yet, so earnings and balance cannot be worked out.</p>
          ) : null}
          {d.summary.pending > 0 ? <p className="text-[14px] text-[#4F5B76]">{formatRupees(d.summary.pending)} is in settlements not yet paid.</p> : null}
          {d.bounds.truncated ? <p className="text-[13px] text-[#4F5B76]">Based on the latest {d.bounds.orderLimit} delivered orders.</p> : null}

          {d.daily && d.daily.length > 0 ? (
            <Card title="Earnings by day and week" description="From delivered orders, after GlowVai's commission.">
              <EarningsBuckets title="Last days" rows={d.daily} />
              <EarningsBuckets title="Weeks starting Monday" rows={d.weekly ?? []} />
            </Card>
          ) : null}

          <Card title="Settlements">
            {d.settlements.length === 0 ? (
              <EmptyState title="No settlements yet" body="Settlements appear here once GlowVai prepares your payout." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="text-[#4F5B76]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Settlement</th>
                      <th className="py-2 pr-3 font-medium">Period</th>
                      <th className="py-2 pr-3 text-right font-medium">Net payout</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.settlements.map((s) => (
                      <tr key={s.id} className="border-t border-[#0B1B3F]/[0.09]">
                        <td className="py-2 pr-3 text-[#0B1B3F]">{s.id}</td>
                        <td className="py-2 pr-3 text-[#4F5B76]">{s.period || "-"}</td>
                        <td className="py-2 pr-3 text-right text-[#0B1B3F]">{formatRupees(s.netPayout)}</td>
                        <td className="py-2"><StatusChip tone={s.status === "RELEASED" ? "ok" : s.status === "ON_HOLD" ? "bad" : "warn"}>{STATUS_LABEL[s.status]}</StatusChip></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card title="Recent delivered orders">
            {d.recentOrders.length === 0 ? (
              <EmptyState title="No delivered orders yet" body="Earnings are counted from orders once they are delivered." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[14px]">
                  <thead className="text-[#4F5B76]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Order</th>
                      <th className="py-2 pr-3 font-medium">Delivered</th>
                      <th className="py-2 pr-3 text-right font-medium">Value</th>
                      <th className="py-2 pr-3 text-right font-medium">Commission</th>
                      <th className="py-2 text-right font-medium">You earn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recentOrders.map((o) => (
                      <tr key={o.orderId} className="border-t border-[#0B1B3F]/[0.09]">
                        <td className="py-2 pr-3 text-[#0B1B3F]">{o.orderId}</td>
                        <td className="py-2 pr-3 text-[#4F5B76]">
                          {o.deliveredAt ? new Date(o.deliveredAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }) : "-"}
                        </td>
                        <td className="py-2 pr-3 text-right text-[#0B1B3F]">{formatRupees(o.gross)}</td>
                        <td className="py-2 pr-3 text-right text-[#4F5B76]">{money(o.commission)}</td>
                        <td className="py-2 text-right text-[#0B1B3F]">{money(o.net)}</td>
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
    <div className="mt-3 overflow-x-auto first:mt-0">
      <p className="text-[13px] font-semibold text-[#4F5B76]">{title}</p>
      <table className="mt-1 w-full text-left text-[14px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-[#0B1B3F]/[0.09]">
              <td className="py-2 pr-3 text-[#0B1B3F]">{r.key}</td>
              <td className="py-2 pr-3 text-[#4F5B76]">{r.orders} {r.orders === 1 ? "order" : "orders"}</td>
              <td className="py-2 pr-3 text-right text-[#4F5B76]">{formatRupees(r.gross)}</td>
              <td className="py-2 text-right font-semibold text-[#0B1B3F]">{r.net === null ? "-" : formatRupees(r.net)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

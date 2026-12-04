import type { OpsOrder } from "@/lib/vendor-web/ops/types";

const STEPS = ["Accepted", "Packed", "Ready", "Collected"] as const;

/** How many steps are finished: 0 for an offer, then 1 Accepted, 2 Packed, 3 Ready, 4 Collected. */
export function orderStage(order: OpsOrder): number {
  if (order.isOffer) return 0;
  if (order.status === "READY_FOR_PICKUP") return 3;
  if (order.status === "PACKED") return 2;
  if (order.status === "VENDOR_ACCEPTED") return 1;
  return 4;
}

/** Four-step strip. The step names are text, so the state does not rely on colour. */
export function OrderSteps({ order }: { order: OpsOrder }) {
  const stage = orderStage(order);
  if (order.cancelled) return null;
  return (
    <ol aria-label="Order progress" className="flex items-center gap-1.5">
      {STEPS.map((label, i) => {
        const done = i < stage;
        const current = i === stage;
        return (
          <li key={label} className="flex min-w-0 flex-1 flex-col gap-1.5" aria-current={current ? "step" : undefined}>
            <span className={`h-1.5 rounded-full transition-colors duration-500 ${done ? "bg-[#0057FB]" : current ? "bg-[#0057FB]/45" : "bg-[#0F172A]/10"}`} />
            <span className={`truncate text-[11px] font-semibold ${done || current ? "text-[#0F172A]" : "text-[#64748B]"}`}>
              {label}
              <span className="sr-only">{done ? ", done" : current ? ", in progress" : ", not yet"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

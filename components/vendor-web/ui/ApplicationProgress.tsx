import { Check } from "lucide-react";
import type { VendorStateName } from "@/lib/vendor-web/types";
import type { ChipTone } from "@/lib/vendor-web/copy";

const STAGES = ["Details", "Submitted", "In review", "Decision"] as const;

/** How many stages are finished, and the tone of the stage in progress, for each store state. */
function progressFor(state: VendorStateName): { done: number; tone: ChipTone } {
  switch (state) {
    case "NO_APPLICATION": return { done: 0, tone: "info" };
    case "SUBMITTED": return { done: 2, tone: "info" };
    case "UNDER_REVIEW": return { done: 2, tone: "info" };
    case "DOCUMENTS_REQUESTED": return { done: 2, tone: "warn" };
    case "REJECTED": return { done: 3, tone: "bad" };
    case "SUSPENDED": return { done: 3, tone: "bad" };
    default: return { done: 4, tone: "ok" };
  }
}

const RING: Record<ChipTone, string> = {
  ok: "border-[#1E9E57] text-[#136C3A]",
  warn: "border-[#0057FB] text-[#0057FB]",
  bad: "border-[#D92D20] text-[#9B2418]",
  info: "border-[#0057FB] text-[#0057FB]",
  neutral: "border-[#D5DEF0] text-[#8A94AB]",
};

/** Four-stage progress for the store application. Presentation only: the state comes from the server. */
export function ApplicationProgress({ state }: { state: VendorStateName }) {
  const { done, tone } = progressFor(state);
  const complete = done >= STAGES.length;
  return (
    <ol aria-label="Application progress" className="vw-card grid grid-cols-4 rounded-[24px] border border-[#0B1B3F]/[0.09] bg-white px-3 py-5 sm:px-6">
      {STAGES.map((label, i) => {
        const finished = i < done;
        const current = i === done && !complete;
        return (
          <li key={label} className="relative flex flex-col items-center gap-2 text-center" aria-current={current ? "step" : undefined}>
            {i > 0 ? <span aria-hidden="true" className={`absolute right-1/2 top-[19px] h-[3px] w-full rounded-full ${i <= done ? "bg-[#0057FB]" : "bg-[#E3EAF8]"}`} /> : null}
            <span
              className={`vw-tick relative z-10 grid h-10 w-10 place-items-center rounded-full border-2 text-[15px] font-semibold ${
                finished ? "border-[#0057FB] bg-[#0057FB] text-white" : current ? `gv-ring-soft bg-white ${RING[tone]}` : "border-[#D5DEF0] bg-white text-[#8A94AB]"
              }`}
            >
              {finished ? <Check aria-hidden="true" width={18} height={18} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`text-[12px] font-semibold sm:text-[13px] ${finished || current ? "text-[#0B1B3F]" : "text-[#8A94AB]"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

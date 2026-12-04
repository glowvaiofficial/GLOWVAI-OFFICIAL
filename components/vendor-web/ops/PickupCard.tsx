"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Field, TextInput } from "@/components/vendor-web/ui/Field";
import { confirmPickup, fetchPickup, type PickupState } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { CopyCodeButton } from "./OrderExtras";

/** The parcel reference (order id, large), the pickup code (huge) and what to say to the rider. */
export function PickupCodeCard({ orderId, reference }: { orderId: string; reference: string }) {
  const [state, setState] = useState<PickupState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await fetchPickup(orderId));
      setError(null);
    } catch (err) {
      setError(messageFor(err));
    }
  }, [orderId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await confirmPickup(orderId, code.trim());
      setDone(true);
      await load();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const verified = done || (state?.verifiedAt ?? 0) > 0;
  return (
    <section aria-label="Pickup code" className="overflow-hidden rounded-[16px] border border-[#CFE3E2] bg-white">
      <div className="bg-[#E8F7F6] px-4 py-4">
        <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#0F5F5C]">Parcel reference</p>
        <p data-testid="parcel-reference" className="mt-0.5 text-[28px] font-bold leading-8 tracking-[0.02em] tabular-nums text-[#0F1A33]">
          {reference}
        </p>
      </div>
      <div className="flex flex-col items-center gap-1 px-4 py-4 text-center">
        {error ? (
          <div className="w-full text-left">
            <Notice tone="error" onRetry={() => void load()}>
              {error}
            </Notice>
          </div>
        ) : null}
        {verified ? (
          <p data-testid="pickup-verified" className="flex items-center gap-2 text-[16px] font-semibold text-[#136C3A]">
            <Check aria-hidden="true" width={20} height={20} strokeWidth={3} />
            Handed over. Pickup code confirmed.
          </p>
        ) : state?.code ? (
          <>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#475569]">Pickup code</p>
            <p aria-label="Pickup code" data-testid="pickup-code" className="select-all text-[52px] font-bold leading-[1.1] tracking-[0.14em] tabular-nums text-[#0F1A33]">
              {state.code}
            </p>
            <p className="text-[14px] text-[#475569]">Show this to the rider</p>
            <CopyCodeButton code={state.code} />
          </>
        ) : !error ? (
          <p className="text-[14px] text-[#475569]">Loading the code...</p>
        ) : null}
      </div>
      {!verified && state?.code ? (
        <div className="border-t border-[#EEF1F7] px-4 py-4">
          <Field id={`pickup-confirm-${orderId}`} label="Rider read out a code? Confirm the handover" error={null}>
            <TextInput id={`pickup-confirm-${orderId}`} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} invalid={false} error={null} />
          </Field>
          <Button className="mt-3" fullWidth disabled={code.length !== 6 || busy} loading={busy} onClick={() => void confirm()}>
            Confirm handover
          </Button>
        </div>
      ) : null}
    </section>
  );
}

const HANDOVER = [
  { id: "ref", text: (ref: string) => `The order number on the parcel is ${ref}` },
  { id: "code", text: () => "The rider's pickup code matches yours" },
  { id: "give", text: () => "You handed the sealed parcel to the rider" },
];

/** Three ticks for the handover. They are an aid on this screen; the pickup code is what the server checks. */
export function HandoverChecklist({ reference }: { reference: string }) {
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setTicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <section aria-labelledby="handover-title" className="rounded-[16px] border border-[#E4E9F2] bg-white p-4">
      <h2 id="handover-title" className="text-[16px] font-bold leading-6 text-[#0F1A33]">
        Handover checklist
      </h2>
      <ul className="mt-2 flex flex-col">
        {HANDOVER.map((h) => {
          const on = ticked.has(h.id);
          return (
            <li key={h.id}>
              <label className="flex min-h-[56px] cursor-pointer items-center gap-3">
                <input type="checkbox" className="peer sr-only" checked={on} onChange={() => toggle(h.id)} />
                <span aria-hidden="true" className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-[#0057FB] peer-focus-visible:ring-offset-2 ${on ? "border-[#0F8B87] bg-[#0F8B87] text-white" : "border-[#94A3B8] bg-white text-transparent"}`}>
                  <Check width={18} height={18} strokeWidth={3} />
                </span>
                <span className="text-[15px] leading-5 text-[#0F172A]">{h.text(reference)}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

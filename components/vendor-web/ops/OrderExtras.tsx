"use client";

import { showToast } from "@/lib/vendor-web/toast";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/vendor-web/ui/Button";
import { Card } from "@/components/vendor-web/ui/Card";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Field, TextArea, TextInput } from "@/components/vendor-web/ui/Field";
import { cancelOrder, confirmPickup, fetchPickup, type PickupState } from "@/lib/vendor-web/ops/api";
import { messageFor } from "@/lib/vendor-web/ops/copy";
import { DECLINE_LABELS, DECLINE_REASONS, declineBody, declineNoteError, type DeclineReason } from "@/lib/vendor-web/ops/decline";

/** Time left on a new offer (10 minutes from when the customer ordered). After that it reads "overdue", never hides the order. */
export function OfferCountdown({ expiresAt }: { expiresAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = expiresAt - now;
  const over = left <= 0;
  const mm = Math.floor(Math.abs(left) / 60000);
  const ss = String(Math.floor((Math.abs(left) % 60000) / 1000)).padStart(2, "0");
  return (
    <p
      role="timer"
      aria-live="off"
      data-testid="offer-countdown"
      className={`rounded-2xl px-4 py-3 text-[15px] font-semibold ${over ? "bg-[#FFF1F0] text-[#B42318]" : left < 120000 ? "bg-[#E6EEFF] text-[#0047D1]" : "bg-[#EEF4FF] text-[#0F172A]"}`}
    >
      {over ? `Offer overdue by ${mm}:${ss}. Accept or decline now.` : `Respond within ${mm}:${ss}`}
    </p>
  );
}

/** Copy button for the pickup code. Falls back to selecting nothing when the clipboard is unavailable (the code stays visible). */
export function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      showToast("Pickup code copied.");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast("Could not copy. Read the code out instead.", "error");
      setCopied(false);
    }
  }
  return (
    <button type="button" onClick={() => void copy()} aria-label="Copy pickup code" className="min-h-[44px] rounded-[12px] px-3 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EEF4FF]">
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/** One line for a list row: the code of my own READY_FOR_PICKUP order, read once when the row appears. Never logged. */
export function PickupCodeLine({ orderId }: { orderId: string }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetchPickup(orderId).then((s) => { if (live && !(s.verifiedAt ?? 0)) setCode(s.code ?? null); }).catch(() => undefined);
    return () => { live = false; };
  }, [orderId]);
  if (!code) return null;
  return (
    <p className="flex items-center justify-between gap-2 rounded-[16px] bg-[#EEF4FF] px-4 py-1" data-testid="pickup-code-line">
      <span className="text-[14px] text-[#475569]">Pickup code <span className="ml-1 text-[20px] font-semibold tracking-[0.2em] text-[#0F172A]">{code}</span></span>
      <CopyCodeButton code={code} />
    </p>
  );
}

/** Pickup code: shown to the delivery partner, who enters it in the rider app. The store can also confirm a code the partner reads out. */
export function PickupPanel({ orderId, onVerified }: { orderId: string; onVerified?: () => void }) {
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
      onVerified?.();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const verified = done || (state?.verifiedAt ?? 0) > 0;
  return (
    <Card title="Pickup code" description="Show this code to the delivery partner. They enter it in their app to take the parcel.">
      {error ? <Notice tone="error" onRetry={() => void load()}>{error}</Notice> : null}
      {verified ? (
        <p className="text-[15px] font-semibold text-[#0B6B3A]" data-testid="pickup-verified">Handed over. Pickup code confirmed.</p>
      ) : state?.code ? (
        <>
          <p aria-label="Pickup code" data-testid="pickup-code" className="select-all text-center text-[40px] font-semibold tracking-[0.3em] text-[#0F172A]">
            {state.code}
          </p>
          <div className="flex justify-center"><CopyCodeButton code={state.code} /></div>
          <div className="mt-3 border-t border-[#E2E8F0] pt-3">
            <Field id={`pickup-confirm-${orderId}`} label="Partner read out a code? Confirm the handover" error={null}>
              <TextInput id={`pickup-confirm-${orderId}`} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} invalid={false} error={null} />
            </Field>
            <Button className="mt-2" fullWidth disabled={code.length !== 6 || busy} loading={busy} onClick={() => void confirm()}>
              Confirm handover
            </Button>
          </div>
        </>
      ) : !error ? (
        <p className="text-[14px] text-[#475569]">Loading the code…</p>
      ) : null}
    </Card>
  );
}

/** Give an accepted or packed order back (stock returns to the store, the order goes to other stores). */
export function GiveBackPanel({ orderId, onDone }: { orderId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noteError = reason ? declineNoteError(reason, note) : null;

  async function submit() {
    if (!reason || noteError) return;
    setBusy(true);
    setError(null);
    try {
      await cancelOrder(orderId, declineBody(reason, note));
      onDone();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-[48px] self-start rounded-full border border-[#B42318]/30 px-5 text-[14px] font-semibold text-[#B42318]">
        Cannot fulfil this order
      </button>
    );
  }
  return (
    <Card title="Give this order back" description="Your reserved stock is returned and the order is offered to other stores. Tell us why.">
      <div role="radiogroup" aria-label="Reason" className="flex flex-col gap-2">
        {DECLINE_REASONS.map((r) => (
          <label key={r} className="flex min-h-[48px] cursor-pointer items-center gap-3 text-[15px] text-[#0F172A]">
            <input type="radio" name="giveback-reason" className="h-5 w-5" checked={reason === r} onChange={() => setReason(r)} />
            {DECLINE_LABELS[r]}
          </label>
        ))}
      </div>
      {reason === "OTHER" ? (
        <Field id="giveback-note" label="Short note" error={noteError}>
          <TextArea id="giveback-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} invalid={!!noteError} error={noteError} />
        </Field>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="mt-3 flex gap-3">
        <Button variant="secondary" onClick={() => setOpen(false)}>Keep the order</Button>
        <Button disabled={!reason || !!noteError || busy} loading={busy} onClick={() => void submit()}>Give back</Button>
      </div>
    </Card>
  );
}

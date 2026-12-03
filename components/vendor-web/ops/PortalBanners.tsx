"use client";

// The two banners on the order screens: connection state (with a Retry now button) and a gentle new-offer alert with a
// short sound and vibration while the portal is open (same approach as the delivery partner portal). Sound can be muted.
import Link from "next/link";
import { connectionText } from "../../../lib/vendor-web/ops/alerts";

export function ConnectionBanner({ state, onRetry, retrying }: { state: "offline" | "reconnecting"; onRetry: () => void; retrying: boolean }) {
  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[#CBD5E1] bg-[#F1F5F9] px-4 py-2.5 text-[14px] text-[#1E293B]">
      <span>{connectionText(state)}</span>
      <button type="button" onClick={onRetry} disabled={retrying} className="vw-press min-h-[44px] shrink-0 rounded-full border border-[#0B1B3F]/15 bg-white px-4 font-semibold disabled:opacity-60">
        {retrying ? "Trying…" : "Retry now"}
      </button>
    </div>
  );
}

export function NewOfferBanner({ count, muted, onMute, onDismiss }: { count: number; muted: boolean; onMute: () => void; onDismiss: () => void }) {
  return (
    <div role="status" aria-live="polite" className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#BFD4FF] bg-[#EAF2FF] px-4 py-2.5 text-[14px] text-[#0B3B8F]">
      <span className="font-semibold">{count === 1 ? "A new order is waiting for you." : `${count} new orders are waiting for you.`}</span>
      <span className="flex items-center gap-2">
        <Link href="/vendor/orders" onClick={onDismiss} className="vw-press inline-flex min-h-[44px] items-center rounded-full bg-[#0057FB] px-4 font-semibold text-white">View</Link>
        <button type="button" onClick={onMute} aria-pressed={muted} className="vw-press min-h-[44px] rounded-full border border-[#0B1B3F]/15 bg-white px-4 font-semibold">{muted ? "Sound off" : "Sound on"}</button>
        <button type="button" onClick={onDismiss} className="vw-press min-h-[44px] rounded-full px-3 font-semibold">Dismiss</button>
      </span>
    </div>
  );
}

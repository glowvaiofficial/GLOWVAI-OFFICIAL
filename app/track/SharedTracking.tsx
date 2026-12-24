"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Section, pillCta, pillGhost } from "@/components/home/shared";
import { fetchSharedTracking, type SharedTracking as Tracking } from "@/glowvai-app/core/services/shopTracking";

const LINK_ERROR = "This tracking link is no longer valid. Ask the customer for a new link.";

const time = (ms: number) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(ms);

const heading = (t: Tracking) => (t.cancelled ? "Order cancelled" : t.delivered ? "Delivered" : t.outForDelivery ? "On the way" : "Getting ready");

export function SharedTracking() {
  const [state, setState] = useState<{ loading: boolean; tracking: Tracking | null; error: string }>({ loading: true, tracking: null, error: "" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("track") ?? "";
    const token = params.get("k") ?? "";
    if (!orderId || !token) {
      setState({ loading: false, tracking: null, error: LINK_ERROR });
      return;
    }
    setState({ loading: true, tracking: null, error: "" });
    void fetchSharedTracking(orderId, token).then((res) => {
      if (alive) setState({ loading: false, tracking: res.data?.tracking ?? null, error: res.error ?? "" });
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const t = state.tracking;
  return (
    <Section labelledBy="track-title" pad="md" className="gv-pg-halo">
      <div className="mx-auto max-w-[560px]">
        <div className="gv-pg-card gv-ring-soft p-6 sm:p-8" aria-live="polite">
          <h1 id="track-title" className="font-display text-[clamp(1.75rem,1.4rem+1.5vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em] text-ink">
            {state.loading ? "Order tracking" : t ? heading(t) : "This link is not available"}
          </h1>
          {state.loading && <p className="mt-3 text-ink-muted">Loading the order status...</p>}
          {!state.loading && !t && (
            <>
              <p className="mt-3 text-ink-muted">{state.error || LINK_ERROR}</p>
              <button type="button" onClick={() => setAttempt((n) => n + 1)} className={`${pillCta} mt-6 cursor-pointer`}>
                Try again
              </button>
            </>
          )}
          {t && (
            <>
              <p className="mt-1 text-[15px] text-ink-muted">Order {t.orderId}</p>
              <p className="mt-4 text-[17px] text-ink">{t.statusText}</p>
              {t.outForDelivery && t.riderFirstName && <p className="mt-2 text-ink-muted">{t.riderFirstName} is bringing the order.</p>}
              {t.expectedWindow && (
                <p className="mt-2 text-ink-muted">
                  Expected between {time(t.expectedWindow.from)} and {time(t.expectedWindow.to)}
                </p>
              )}
              {t.delayed && t.delayText && <p className="mt-2 font-medium text-ink">{t.delayText}</p>}
              <p className="mt-6 border-t border-ink/10 pt-4 text-[14px] text-ink-light">
                This is a shared view of the order status. It does not show personal details, and the link stops working after 48 hours.
              </p>
            </>
          )}
        </div>
        <div className="mt-6 text-center">
          <Link href="/" className={pillGhost}>
            About GlowVai
          </Link>
        </div>
      </div>
    </Section>
  );
}

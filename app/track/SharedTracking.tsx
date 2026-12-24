"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Section, pillCta, pillGhost } from "@/components/home/shared";
import type { PublicTrackingView as Tracking } from "@/lib/shop/trackingShare";

const LINK_ERROR = "This tracking link is no longer valid. Ask the customer for a new link.";

// Asks for the public view of one order. It never throws, and it does not load the shop app.
async function load(orderId: string, token: string): Promise<{ tracking: Tracking | null; error: string }> {
  try {
    const res = await fetch(`/api/shop/shared-tracking?${new URLSearchParams({ orderId, k: token })}`, { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; tracking?: Tracking; error?: string } | null;
    return res.ok && body?.ok && body.tracking ? { tracking: body.tracking, error: "" } : { tracking: null, error: body?.error || LINK_ERROR };
  } catch {
    return { tracking: null, error: "We could not reach GlowVai. Check your connection and try again." };
  }
}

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
    void load(orderId, token).then((res) => {
      if (alive) setState({ loading: false, ...res });
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const t = state.tracking;
  return (
    <Section labelledBy="track-title" pad="md" className="gv-pg-halo">
      <div className="mx-auto max-w-[560px]">
        <div className="gv-ring-soft rounded-[28px] bg-white p-6 sm:p-8" aria-live="polite">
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

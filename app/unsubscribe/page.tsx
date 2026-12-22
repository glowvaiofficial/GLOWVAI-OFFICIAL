"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Section, focusRing } from "@/components/home/shared";
import { Eyebrow } from "@/components/pages/kit";

const input = "gv-field";

function UnsubscribeContent() {
  const searchParams = useSearchParams();
  // The signed token from the link in a GLOW VAI email. Without it nothing can be unsubscribed, so the form is not shown.
  const token = searchParams.get("token") || "";

  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!token) return;
    fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, { headers: { Accept: "application/json" } })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.email) {
          setEmail(data.email);
        } else {
          setStatus("error");
          setErrorMessage("This unsubscribe link is not valid. Use the unsubscribe link at the bottom of any GLOW VAI email.");
        }
      })
      .catch(() => {});
  }, [token]);

  const handleUnsubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("submitting");
    setErrorMessage("");

    try {
      const res = await fetch("/api/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const data = await res.json();
      if (res.ok && data.ok) {
        setStatus("success");
      } else {
        setStatus("error");
        setErrorMessage(data.error || "We could not unsubscribe you. Please try again.");
      }
    } catch {
      setStatus("error");
      setErrorMessage("Network error. Please try again.");
    }
  };

  return (
    <div className="bg-paper text-ink">
      <Section pad="md" labelledBy="unsub-title" className="gv-pg-halo">
        <div className="mx-auto max-w-[560px]">
          <Eyebrow>Email preferences</Eyebrow>
          <h1 id="unsub-title" className="mt-4 font-display font-semibold text-[clamp(2.25rem,1.5rem+3.6vw,4.25rem)] leading-[1.04] tracking-[-0.03em]">
            Unsubscribe.
          </h1>

          {status === "success" ? (
            <div role="status" className="mt-10 gv-pg-card p-6 sm:p-8 space-y-3">
              <p className="font-display font-semibold text-2xl">You are unsubscribed.</p>
              <p className="text-[17px] text-ink-muted">
                Your email has been removed from GLOW VAI marketing emails. Order updates about any orders you place will still be sent.
              </p>
            </div>
          ) : !token ? (
            <div role="status" className="mt-10 gv-pg-card p-6 sm:p-8 space-y-3">
              <p className="font-display font-semibold text-2xl">Use the link in your email.</p>
              <p className="text-[17px] text-ink-muted">
                To stop GLOW VAI marketing emails, open the &ldquo;Unsubscribe&rdquo; link at the bottom of any email we sent you. That link
                proves the address is yours, so nobody else can unsubscribe you.
              </p>
            </div>
          ) : (
            <form onSubmit={handleUnsubscribe} noValidate className="mt-10 space-y-5 gv-pg-card p-6 sm:p-8">
              <div>
                <label htmlFor="unsub-email" className="block text-sm font-semibold">Email address</label>
                <input
                  id="unsub-email"
                  type="email"
                  readOnly
                  value={email}
                  placeholder="Checking your link…"
                  aria-invalid={status === "error"}
                  aria-describedby={status === "error" ? "unsub-error" : undefined}
                  className={`${input} mt-2`}
                />
              </div>

              {status === "error" && (
                <p id="unsub-error" role="alert" className="text-[15px] text-[#9B1C1C]">
                  {errorMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={status === "submitting"}
                className={`w-full min-h-[52px] rounded-full bg-brand text-white font-semibold hover:bg-brand-dark disabled:opacity-50 ${focusRing}`}
              >
                {status === "submitting" ? "Processing…" : "Unsubscribe"}
              </button>
            </form>
          )}

          <p className="mt-8 text-ink-muted">
            <Link href="/" className={`gv-link-inline underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`}>
              Back to the home page
            </Link>
            {" · "}
            <Link href="/privacy" className={`gv-link-inline underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`}>
              Privacy policy
            </Link>
          </p>
        </div>
      </Section>
    </div>
  );
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={<div className="bg-paper min-h-[50vh] p-10 text-ink-muted">Loading…</div>}>
      <UnsubscribeContent />
    </Suspense>
  );
}

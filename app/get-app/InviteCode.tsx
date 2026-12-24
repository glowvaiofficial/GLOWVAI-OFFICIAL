"use client";

import React, { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { focusRing } from "@/components/home/shared";
import { referralCodeFromLink } from "@/lib/shop/growth/pendingReferral";

// A friend's code from a share link (/shop?ref=CODE comes here as /get-app?ref=CODE), to type into the app's Rewards screen.
export function InviteCode() {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCode(referralCodeFromLink(new URLSearchParams(window.location.search).get("ref")));
  }, []);

  if (!code) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Copy blocked: the code can still be read and typed.
    }
  };

  return (
    <div className="gv-ring-soft mt-7 flex max-w-[440px] items-center justify-between gap-4 rounded-[20px] bg-white p-4">
      <div>
        <p className="text-[14px] text-ink-muted">Your invite code. Enter it under Rewards in the app.</p>
        <p className="mt-1 text-xl font-bold tracking-[0.08em] text-ink">{code}</p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-ink/15 px-4 text-[15px] font-medium text-ink hover:border-brand hover:text-brand ${focusRing}`}
      >
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}

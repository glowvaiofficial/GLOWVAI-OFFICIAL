"use client";

import React, { useEffect, useState } from "react";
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
    <div className="mt-7 flex max-w-[440px] items-center justify-between gap-4 border-y border-ink/20 py-4">
      <p>
        Your invite code. Enter it under Rewards in the app.
        <strong className="a-h3 block">{code}</strong>
      </p>
      <button type="button" onClick={() => void copy()} className="a-link min-h-11 shrink-0 cursor-pointer">{copied ? "Copied" : "Copy"}</button>
    </div>
  );
}

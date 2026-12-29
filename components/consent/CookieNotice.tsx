"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { captureUtmParameters } from "@/lib/analytics/utm";
import { isCookieNoticeHidden } from "@/lib/consent/notice";

/**
 * GLOW VAI Basic Consent Mode Banner.
 * Rules:
 * - Shows on first visit.
 * - Does not block main UI CTA.
 * - Equal weight buttons: "Accept analytics" and "No thanks".
 * - Saved in localStorage as gv_consent.
 * - Provides window event gv_open_cookie_settings for footer re-triggering.
 */

export interface ConsentState {
  analytics: boolean;
  version: number;
  ts: number;
}

export function CookieNotice() {
  const [showBanner, setShowBanner] = useState(false);
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);
  const visible = showBanner && !isCookieNoticeHidden(pathname);

  // While the bar is visible the page reserves the space it covers (see .gv-consent-open in globals.css), so it never
  // sits on top of the last lines or buttons of a page. Removed again when the choice is saved.
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    const apply = () => {
      const h = barRef.current?.getBoundingClientRect().height ?? 0;
      root.style.setProperty("--gv-consent-h", `${Math.ceil(h)}px`);
    };
    root.setAttribute("data-gv-consent-open", "");
    apply();
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      root.removeAttribute("data-gv-consent-open");
      root.style.removeProperty("--gv-consent-h");
    };
  }, [visible]);

  useEffect(() => {
    // Capture UTM parameters into sessionStorage on load
    captureUtmParameters();

    try {
      const raw = localStorage.getItem("gv_consent");
      if (!raw) {
        setShowBanner(true);
      }
    } catch {
      setShowBanner(true);
    }

    // Asked for again from the footer: show the notice and move focus to it, so keyboard users can answer.
    const handleReopen = () => {
      setShowBanner(true);
      window.setTimeout(() => document.getElementById("btn-accept-analytics")?.focus(), 0);
    };
    window.addEventListener("gv_open_cookie_settings", handleReopen);
    return () => window.removeEventListener("gv_open_cookie_settings", handleReopen);
  }, []);

  const updateConsent = (analyticsGranted: boolean) => {
    const consentState: ConsentState = {
      analytics: analyticsGranted,
      version: 1,
      ts: Date.now(),
    };

    try {
      localStorage.setItem("gv_consent", JSON.stringify(consentState));
    } catch (err) {
      console.error("Failed to save consent state:", err);
    }

    setShowBanner(false);

    // Update window gtag consent
    if (typeof (window as any).gtag === "function") {
      (window as any).gtag("consent", "update", {
        analytics_storage: analyticsGranted ? "granted" : "denied",
      });
    }

    // Dispatch event for GA4Script listener
    window.dispatchEvent(new CustomEvent("gv_consent_updated", { detail: consentState }));
  };

  // The rider page is a work tool: the banner would cover the deliveries. Partners see it on other pages.
  // Rider and vendor pages never show the notice (see lib/consent/notice.ts). Their analytics
  // follow the choice already saved on the shop, which GA4Script reads on mount.
  if (!showBanner || isCookieNoticeHidden(pathname)) return null;

  return (
    <div
      ref={barRef}
      role="dialog"
      aria-label="Privacy and analytics choice"
      className="gv-consent-banner"
    >
      <p>
        May we count which pages people read? We never send your name, phone, email or photos.{" "}
        <Link href="/privacy">Privacy policy</Link>
      </p>
      <div>
        <button id="btn-accept-analytics" onClick={() => updateConsent(true)}>Yes</button>
        <button id="btn-decline-analytics" onClick={() => updateConsent(false)}>No thanks</button>
      </div>
    </div>
  );
}

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("gv_open_cookie_settings"))}
      className={className}
    >
      Cookie settings
    </button>
  );
}

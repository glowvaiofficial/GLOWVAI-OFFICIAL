"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { AnnouncementBar } from "./AnnouncementBar";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { StickyCtaBar } from "./StickyCtaBar";
import { WhatsAppButton } from "./WhatsAppButton";
import { ReferralCapture } from "./ReferralCapture";
import { RouteTransition } from "@/components/motion/RouteTransition";
import { isVendorPath } from "@/lib/vendor-web/chrome";

// Vendor and rider addresses whose page draws its own <main id="main"> (the portal shells). There the wrapper stays a
// plain box, so a page never holds one main inside another. Any other address keeps the wrapper's main.
const RIDER_SHELL_PAGES = ["/rider/sign-in", "/rider/create-account", "/rider/verify-email", "/rider/onboarding", "/rider/status"];

interface HeaderAndFooterWrapperProps {
  children: React.ReactNode;
  city: string;
}

export function HeaderAndFooterWrapper({ children, city }: HeaderAndFooterWrapperProps) {
  const pathname = usePathname();

  // The shop runs the glowvai app shell, which has its own navigation and bottom bar.
  // The rider page is a standalone tool for delivery partners: no site navigation or promotional bars.
  if (pathname?.startsWith("/rider")) {
    if (RIDER_SHELL_PAGES.includes(pathname)) return <div className="flex-1">{children}</div>;
    return <main id="main" className="flex-1">{children}</main>;
  }

  // The vendor store runs its own shell (VendorShell), with its own top bar and navigation.
  if (isVendorPath(pathname)) {
    // /vendor itself only redirects and has no main of its own.
    if (pathname !== "/vendor") return <div className="flex-1">{children}</div>;
    return <main id="main" className="flex-1">{children}</main>;
  }

  if (pathname?.startsWith("/shop")) {
    return (
      <>
        <ReferralCapture />
        <main id="main" className="flex-1">{children}</main>
      </>
    );
  }

  return (
    <>
      <ReferralCapture />
      <RouteTransition />
      <AnnouncementBar city={city} />
      <Navbar />
      {/* The phone sticky CTA is fixed to the bottom edge: the page keeps clear of it. */}
      <main id="main" className="flex-1 gv-clear-sticky-cta">{children}</main>
      {/* On a product page the phone "Add to bag" bar stays up to the very end, so the footer keeps clear of it too. */}
      <div className={pathname?.startsWith("/product/") ? "gv-clear-sticky-cta" : undefined}>
        <Footer />
      </div>
      <StickyCtaBar />
      <WhatsAppButton />
    </>
  );
}

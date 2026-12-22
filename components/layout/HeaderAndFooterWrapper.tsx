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

interface HeaderAndFooterWrapperProps {
  children: React.ReactNode;
  city: string;
}

export function HeaderAndFooterWrapper({ children, city }: HeaderAndFooterWrapperProps) {
  const pathname = usePathname();

  // The shop runs the glowvai app shell, which has its own navigation and bottom bar.
  // The rider page is a standalone tool for delivery partners: no site navigation or promotional bars.
  if (pathname?.startsWith("/rider")) {
    return <main id="main" className="flex-1">{children}</main>;
  }

  // The vendor store runs its own shell (VendorShell), with its own top bar and navigation.
  if (isVendorPath(pathname)) {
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

"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Navbar } from "./Navbar";
import { Footer } from "./Footer";
import { ReferralCapture } from "./ReferralCapture";
import { isVendorPath } from "@/lib/vendor-web/chrome";

// Vendor and rider addresses whose page draws its own <main id="main"> (the portal shells). There the wrapper stays a
// plain box, so a page never holds one main inside another. Any other address keeps the wrapper's main.
const RIDER_SHELL_PAGES = ["/rider/sign-in", "/rider/create-account", "/rider/verify-email", "/rider/onboarding", "/rider/status"];

interface HeaderAndFooterWrapperProps {
  children: React.ReactNode;
}

export function HeaderAndFooterWrapper({ children }: HeaderAndFooterWrapperProps) {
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
    <div className="gv-art">
      <ReferralCapture />
      <Navbar />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}

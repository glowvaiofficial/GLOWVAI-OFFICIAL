"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { APP_CTA_LABEL } from "@/config/app";
import { getAssetPath } from "@/lib/utils";

export function StickyCtaBar() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const hidden = pathname === "/face-analysis" || pathname.startsWith("/admin") || pathname.startsWith("/product/");

  // While the bar is down, the cookie notice and the chat button use its place, so they do not cover the hero button.
  useEffect(() => {
    if (hidden || visible) return;
    const root = document.documentElement;
    root.setAttribute("data-gv-sticky-down", "");
    return () => root.removeAttribute("data-gv-sticky-down");
  }, [hidden, visible]);

  useEffect(() => {
    const update = () => {
      const scrolled = window.scrollY > 640;
      const nearEnd = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 900;
      // On the home page the scan story has its own buttons and uses the bottom of the screen: the bar waits until it is past.
      const story = document.getElementById("scan-story");
      const inStory = !!story && story.getBoundingClientRect().bottom > window.innerHeight * 0.5;
      setVisible(scrolled && !nearEnd && !inStory);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [pathname]);

  if (hidden) return null;

  return (
    <div
      className={`md:hidden fixed inset-x-0 bottom-0 z-[60] bg-white/95 backdrop-blur border-t border-ink/10 rounded-t-[24px] shadow-[0_-10px_30px_-12px_rgba(0,87,251,.25)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        visible ? "translate-y-0" : "translate-y-full"
      }`}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-hidden={!visible}
    >
      <div className="h-[72px] px-[var(--gv-gutter)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative hidden h-10 w-10 min-[400px]:block rounded-full overflow-hidden bg-paper-deep shrink-0 gv-ring-soft">
            <Image
              src={getAssetPath("/images/hero/face-scan-selfie.webp")}
              alt=""
              fill
              sizes="40px"
              className="object-cover"
            />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink leading-tight whitespace-nowrap">Skin scan in our app</p>
            <p className="text-[12px] text-ink-muted">{APP_CTA_LABEL}</p>
          </div>
        </div>
        <Link href="/face-analysis" tabIndex={visible ? 0 : -1} data-track="scan_cta_click" data-track-location="sticky_bar" className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-brand px-5 text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand">See how</Link>
      </div>
    </div>
  );
}

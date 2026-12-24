"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { navLinks } from "@/config/nav";
import { GET_APP_HREF } from "@/config/app";
import { Menu, Smartphone } from "lucide-react";
import { MobileMenu } from "./MobileMenu";
import { cn, getAssetPath } from "@/lib/utils";

function GlowVaiLogo() {
  return (
    <span className="flex items-center gap-2.5 select-none">
      <Image src={getAssetPath("/brand/glowvai-wordmark.png")} alt="GLOW VAI" width={132} height={35} priority className="h-8 w-auto" />
    </span>
  );
}

const focusRing =
  "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";

export function Navbar() {
  const pathname = usePathname();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[300] focus:bg-white focus:text-ink focus:px-4 focus:py-3 focus:rounded-full focus:border-2 focus:border-brand"
      >
        Skip to main content
      </a>

      <header
        className={cn(
          "sticky top-0 z-40 w-full min-h-16 lg:min-h-[72px] border-b flex items-center transition-[background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          // One height at all times, so nothing jumps; only the surface changes once the page scrolls.
          isScrolled ? "bg-white/90 backdrop-blur-md border-[#E2E7F0] shadow-[0_8px_24px_-18px_rgba(10,46,138,0.45)]" : "bg-paper border-transparent"
        )}
      >
        <div className="w-full gv-page flex items-center justify-between gap-4">
          <Link href="/" className={cn("-ml-1 p-1 rounded-lg min-h-11 inline-flex items-center", focusRing)}>
            <GlowVaiLogo />
          </Link>

          <nav className="hidden lg:flex items-center gap-2" aria-label="Primary">
            {navLinks.map((link) => {
              const active = !link.href.includes("#") && (pathname === link.href || pathname.startsWith(link.href + "/"));
              return (
                <Link
                  key={link.title}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "gv-navlink relative inline-flex min-h-11 items-center px-3.5 text-[15px] font-medium rounded-lg transition-colors duration-200",
                    active ? "text-brand" : "text-ink hover:text-brand",
                    focusRing
                  )}
                >
                  {link.title}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <div>
              <Link
                href={GET_APP_HREF}
                data-track="get_app_click"
                data-track-location="nav"
                className={cn(
                  "gv-scanring inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 text-[15px] font-medium text-white transition-colors duration-200 hover:bg-brand-dark",
                  focusRing
                )}
              >
                <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />
                Get the app
              </Link>
            </div>

            <button
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className={cn("lg:hidden w-11 h-11 inline-flex items-center justify-center rounded-full text-ink transition-colors cursor-pointer hover:bg-brand/[0.07]", focusRing)}
            >
              <Menu className="w-6 h-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <MobileMenu
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
      />
    </>
  );
}

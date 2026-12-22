"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { navLinks } from "@/config/nav";
import { BRAND_NAME } from "@/config/site";
import { ShoppingBag, Menu, UserRound, ScanFace } from "lucide-react";
import { MobileMenu } from "./MobileMenu";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { cn, getAssetPath } from "@/lib/utils";
import { useCartStore } from "@/lib/store/cart";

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
  const [signedIn, setSignedIn] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const openCart = useCartStore((s) => s.openCart);

  const cartItems = useCartStore((s) => s.items);
  const cartItemCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);

  // The shop sets this flag when a phone account is signed in (see glowvai-app AppContext); the header only changes its words.
  useEffect(() => {
    try {
      setSignedIn(window.localStorage.getItem("gv-signed-in") === "1");
    } catch {
      setSignedIn(false);
    }
  }, [pathname]);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("gv:open-cart", openCart);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("gv:open-cart", openCart);
    };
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
            <button
              onClick={() => openCart()}
              aria-label={`Cart, ${cartItemCount} ${cartItemCount === 1 ? "item" : "items"}`}
              className={cn(
                "relative w-11 h-11 inline-flex items-center justify-center rounded-full border border-[#E2E7F0] bg-white text-ink transition-colors cursor-pointer hover:border-brand hover:text-brand",
                focusRing
              )}
            >
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              {cartItemCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-brand text-white font-semibold text-xs flex items-center justify-center ring-2 ring-white">
                  {cartItemCount}
                </span>
              )}
            </button>

            <Link
              href={signedIn ? "/shop?screen=profile-tab" : "/shop?screen=auth-login"}
              aria-label={signedIn ? "Open your account" : "Sign in or create account"}
              data-track="signin_click"
              data-track-location="nav"
              className={cn(
                "h-11 inline-flex items-center justify-center gap-2 rounded-full border border-[#E2E7F0] bg-white px-3 text-[15px] font-medium text-ink transition-colors lg:pl-4 lg:pr-4 hover:border-brand hover:text-brand",
                focusRing
              )}
            >
              <UserRound className="w-5 h-5" aria-hidden="true" />
              <span className="hidden lg:inline">{signedIn ? "Account" : "Sign in"}</span>
            </Link>

            <div className="hidden sm:block">
              <Link
                href="/face-analysis"
                data-track="scan_cta_click"
                data-track-location="nav"
                className={cn(
                  "gv-scanring inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 text-[15px] font-medium text-white transition-colors duration-200 hover:bg-brand-dark",
                  focusRing
                )}
              >
                <ScanFace className="h-[18px] w-[18px]" aria-hidden="true" />
                Skin scan app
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
        cartCount={cartItemCount}
        onOpenCart={() => openCart()}
      />

      <CartDrawer />
    </>
  );
}

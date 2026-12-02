"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "next/image";
import { navLinks } from "@/config/nav";
import { BRAND_NAME } from "@/config/site";
import { ShoppingBag, Menu, UserRound } from "lucide-react";
import { MobileMenu } from "./MobileMenu";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { cn, getAssetPath } from "@/lib/utils";
import { useCartStore } from "@/lib/store/cart";

function GlowVaiLogo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none group">
      <Image src={getAssetPath(light ? "/brand/glowvai-wordmark-white.png" : "/brand/glowvai-wordmark.png")} alt="GLOW VAI" width={132} height={35} priority className="h-8 w-auto" />
      <span className={cn("hidden min-[480px]:inline md:hidden lg:inline text-[11px] font-semibold tracking-[0.12em] uppercase px-2.5 py-1 rounded-full transition-colors duration-300", light ? "text-white bg-white/15" : "text-brand bg-brand/[0.08]")}>
        Quick commerce
      </span>
    </div>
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

  // On the home page the bar sits over the dark hero picture: transparent with white text at the top, solid white once the page scrolls.
  // Every other page keeps the normal white bar.
  const overHero = pathname === "/";
  const onHero = overHero && !isScrolled;

  // The shop sets this flag when a phone account is signed in (see glowvai-app AppContext); the header only changes its words.
  useEffect(() => {
    try {
      setSignedIn(window.localStorage.getItem("gv-signed-in") === "1");
    } catch {
      setSignedIn(false);
    }
  }, [pathname]);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 40);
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
          "sticky top-0 z-40 w-full border-b flex items-center transition-[background-color,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          // On the home page the bar keeps one height and the page slides up under it, so nothing jumps when it changes colour.
          overHero ? "min-h-16 lg:min-h-[76px] -mb-16 lg:-mb-[76px]" : isScrolled ? "min-h-16" : "min-h-16 lg:min-h-[76px]",
          onHero ? "bg-transparent border-transparent" : "bg-white border-ink/10"
        )}
      >
        <div className="w-full gv-page flex items-center justify-between gap-4">
          <Link
            href="/"
            className={cn("-ml-1 p-1 rounded-lg min-h-11 inline-flex items-center", focusRing)}
          >
            <GlowVaiLogo light={onHero} />
          </Link>

          <nav className="hidden md:flex items-center gap-1 lg:gap-3" aria-label="Primary">
            {navLinks.map((link) => {
              const active = !link.href.includes("#") && (pathname === link.href || pathname.startsWith(link.href + "/"));
              return (
                <Link
                  key={link.title}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative inline-flex min-h-11 items-center px-3.5 text-sm lg:text-[15px] font-medium rounded-full transition-colors duration-200",
                    onHero
                      ? active ? "bg-white/20 text-white" : "text-white hover:bg-white/10"
                      : active ? "bg-brand/[0.09] text-brand" : "text-ink hover:bg-brand/[0.06] hover:text-brand",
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
                "relative w-11 h-11 inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer",
                onHero ? "border-white/45 text-white hover:border-white hover:bg-white/10" : "border-ink/15 text-ink hover:border-brand hover:text-brand",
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
                "h-11 inline-flex items-center justify-center gap-2 rounded-full border px-3 text-[15px] font-semibold transition-colors md:px-4",
                onHero ? "border-white/45 text-white hover:border-white hover:bg-white/10" : "border-ink/15 text-ink hover:border-brand hover:text-brand",
                focusRing
              )}
            >
              <UserRound className="w-5 h-5" aria-hidden="true" />
              <span className="hidden md:inline">{signedIn ? "Account" : "Sign in"}</span>
            </Link>

            <div className="hidden sm:block">
              <Link
                href="/face-analysis"
                data-track="scan_cta_click"
                data-track-location="nav"
                className={cn(
                  "inline-flex min-h-11 items-center justify-center rounded-full px-5 text-[15px] font-semibold transition-colors duration-200 active:translate-y-px",
                  onHero ? "bg-white text-brand hover:bg-white/90" : "bg-brand text-white hover:bg-brand-dark",
                  focusRing
                )}
              >
                Scan my face
              </Link>
            </div>

            <button
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className={cn(
                "md:hidden w-11 h-11 inline-flex items-center justify-center rounded-full transition-colors cursor-pointer",
                onHero ? "text-white hover:bg-white/10" : "text-ink hover:bg-brand/[0.07]",
                focusRing
              )}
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

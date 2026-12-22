"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { navLinks } from "@/config/nav";
import { BRAND_NAME } from "@/config/site";
import { usePathname } from "next/navigation";
import { X, ShoppingBag, ArrowRight, ScanLine, UserRound } from "lucide-react";
import { getAssetPath } from "@/lib/utils";

interface MobileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  cartCount: number;
  onOpenCart: () => void;
}

export function MobileMenu({
  isOpen,
  onClose,
  cartCount,
  onOpenCart,
}: MobileMenuProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    try {
      setSignedIn(window.localStorage.getItem("gv-signed-in") === "1");
    } catch {
      setSignedIn(false);
    }
  }, [isOpen]);
  const pathname = usePathname();

  // Lock scroll, trap focus, hide the page behind the sheet, restore focus on close
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const behind = Array.from(document.querySelectorAll<HTMLElement>("header, #main, footer"));
    behind.forEach((el) => el.setAttribute("inert", ""));
    document.body.style.overflow = "hidden";
    document.querySelector<HTMLElement>("[data-menu-close]")?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      behind.forEach((el) => el.removeAttribute("inert"));
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
      opener?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const ring =
    "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Navigation menu"
      className="gv-menu-sheet fixed inset-0 z-[200] h-[100dvh] bg-white flex flex-col overflow-y-auto overscroll-contain px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      {/* Top header */}
      <div className="flex min-h-14 items-center justify-between">
        <Link href="/" onClick={onClose} className={`flex items-center gap-2 select-none rounded-full ${ring}`}>
          <Image src={getAssetPath("/brand/glowvai-wordmark.png")} alt="GLOW VAI" width={113} height={30} className="h-[30px] w-auto" />
        </Link>

        <button
          onClick={onClose}
          aria-label="Close menu"
          className={`w-11 h-11 rounded-full border border-ink/15 hover:border-brand hover:text-brand flex items-center justify-center text-ink transition-colors cursor-pointer ${ring}`}
          data-menu-close
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Main links */}
      <nav className="flex flex-col py-4" aria-label="Mobile">
        {navLinks.map((link) => {
          const active = !link.href.includes("#") && (pathname === link.href || pathname.startsWith(link.href + "/"));
          return (
            <Link
              key={link.title}
              href={link.href}
              onClick={onClose}
              aria-current={active ? "page" : undefined}
              className={`flex items-center justify-between min-h-16 px-1 text-[1.625rem] font-semibold tracking-[-0.01em] border-b border-ink/10 transition-colors ${
                active ? "text-brand" : "text-ink hover:text-brand"
              } ${ring}`}
            >
              <span>{link.title}</span>
              <span
                aria-hidden="true"
                className={`flex h-9 w-9 items-center justify-center rounded-full bg-white ${active ? "gv-ring-soft text-brand" : "border border-ink/15 text-ink-light"}`}
              >
                <ArrowRight className="w-4 h-4" />
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Actions and contact */}
      <div className="mt-auto space-y-3 pt-4">
        <Link
          href="/face-analysis"
          onClick={onClose}
          data-track="scan_cta_click"
          data-track-location="mobile_menu"
          className={`flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-full bg-brand px-7 text-[1.0625rem] font-semibold text-white transition-colors hover:bg-brand-dark ${ring}`}
        >
          <ScanLine className="w-5 h-5" aria-hidden="true" />
          <span>Skin scan in our app</span>
        </Link>

        <Link
          href={signedIn ? "/shop?screen=profile-tab" : "/shop?screen=auth-login"}
          onClick={onClose}
          data-track="signin_click"
          data-track-location="mobile_menu"
          className={`w-full min-h-[52px] flex items-center justify-center gap-2 bg-white text-ink font-semibold px-4 rounded-full border border-ink/15 hover:border-brand hover:text-brand transition-colors ${ring}`}
        >
          <UserRound className="w-5 h-5" aria-hidden="true" />
          <span>{signedIn ? "My account and orders" : "Sign in or create account"}</span>
        </Link>

        <button
          onClick={() => {
            onClose();
            onOpenCart();
          }}
          className={`w-full min-h-[52px] flex items-center justify-center gap-2 bg-white text-ink font-semibold px-4 rounded-full border border-ink/15 hover:border-brand hover:text-brand transition-colors cursor-pointer ${ring}`}
        >
          <ShoppingBag className="w-5 h-5" aria-hidden="true" />
          <span>View cart ({cartCount})</span>
        </button>

        {/* Contact & Social Links in Mobile Drawer */}
        <div className="pt-1 text-center space-y-1 text-[13px] text-ink-muted">
          <div className="flex flex-wrap justify-center items-center gap-x-4">
            <a href="tel:+918977855998" className="inline-flex min-h-11 items-center font-semibold text-ink hover:text-brand">
              +91 89778 55998
            </a>
            <span aria-hidden="true">·</span>
            <a href="mailto:glowvai.official@gmail.com" className="inline-flex min-h-11 items-center font-semibold text-ink hover:text-brand">
              glowvai.official@gmail.com
            </a>
          </div>

          <div className="flex justify-center items-center gap-3 pt-1">
            <a
              href="https://www.instagram.com/glowvai"
              aria-label="GLOW VAI on Instagram"
              target="_blank"
              rel="noopener noreferrer"
              className="w-11 h-11 rounded-full border border-ink/15 flex items-center justify-center text-ink hover:border-brand hover:text-brand transition-colors"
            >
              <svg className="w-[18px] h-[18px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
              </svg>
            </a>
            <a
              href="https://x.com/Glowvai"
              aria-label="GLOW VAI on X"
              target="_blank"
              rel="noopener noreferrer"
              className="w-11 h-11 rounded-full border border-ink/15 flex items-center justify-center text-ink hover:border-brand hover:text-brand transition-colors"
            >
              <svg className="w-[18px] h-[18px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
              </svg>
            </a>
            <a
              href="https://www.linkedin.com/company/glowvai/"
              aria-label="GLOW VAI on LinkedIn"
              target="_blank"
              rel="noopener noreferrer"
              className="w-11 h-11 rounded-full border border-ink/15 flex items-center justify-center text-ink hover:border-brand hover:text-brand transition-colors"
            >
              <svg className="w-[18px] h-[18px] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"/>
              </svg>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

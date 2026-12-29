"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { navLinks } from "@/config/nav";
import { MainCta } from "@/components/art/art";

const Logo = () => (
  <Link href="/" className="a-logo" aria-label="Glowvai home">
    <Image src="/brand/glowvai-wordmark.png" alt="Glowvai" width={132} height={35} priority />
  </Link>
);

/** Two or three pen strokes: the menu mark, or the cross that closes it. */
const Strokes = ({ open }: { open: boolean }) => (
  <svg width="30" height="24" viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
    {open ? <path d="M6 3.5C11 9 18 15.5 24 20.5M24 3C18 9.5 11 15 6.5 21" /> : <path d="M2 5C9 4.2 20 5.6 28 4.6M2.5 12.2C11 11.4 19 12.8 27.5 11.8M2 19.4C8 18.8 16 19.8 22 19" />}
  </svg>
);

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const current = (href: string) => (pathname === href ? "page" : undefined);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setOpen(false);
      if (e.key !== "Tab" || !sheet.current) return;
      const stops = [...sheet.current.querySelectorAll<HTMLElement>("a, button")];
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus(); }
    };
    document.addEventListener("keydown", onKey);
    const button = opener.current;
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = before; button?.focus(); };
  }, [open]);

  return (
    <header className="a-head">
      <a href="#main" className="sr-only focus:not-sr-only">Skip to the page</a>
      <div className="gv-page a-head-in">
        <Logo />
        <nav aria-label="Main" className="a-nav">
          {navLinks.map((l) => <Link key={l.href} href={l.href} aria-current={current(l.href)}>{l.title}</Link>)}
        </nav>
        <MainCta from="header" small />
        <button ref={opener} type="button" className="a-burger" aria-label="Open the menu" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}><Strokes open={false} /></button>
      </div>
      {open && (
        <div ref={sheet} role="dialog" aria-modal="true" aria-label="Menu" className="a-menu">
          <div className="gv-page a-head-in">
            <Logo />
            <button type="button" className="a-burger" aria-label="Close the menu" onClick={() => setOpen(false)}><Strokes open /></button>
          </div>
          <nav aria-label="Main" className="gv-page">
            <ul>
              {[{ title: "Home", href: "/" }, ...navLinks].map((l) => <li key={l.href}><Link href={l.href} aria-current={current(l.href)} onClick={() => setOpen(false)}>{l.title}</Link></li>)}
            </ul>
          </nav>
        </div>
      )}
    </header>
  );
}

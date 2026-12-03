"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Bell, Boxes, Ellipsis, ChartColumn, ClipboardList, House, LifeBuoy, Lightbulb, ShieldCheck, UserRound, Wallet, Landmark, type LucideProps } from "lucide-react";
import { signOutVendor, useVendorSession } from "@/lib/vendor-web/session";
import { VENDOR_HOME_ROUTES } from "@/lib/vendor-web/routing";
import { messageForError } from "@/lib/vendor-web/errors";
import { Notice } from "./ui/Notice";
import { Skeleton } from "./ui/Skeleton";
import { StatusChip } from "./ui/StatusChip";

export interface VendorNavItem {
  href: string;
  label: string;
  icon: ComponentType<LucideProps>;
}

/** The store's navigation, in order. The operations team adds its pages here; the shell renders whatever is listed. */
export const VENDOR_NAV_ITEMS: readonly VendorNavItem[] = [
  { href: "/vendor", label: "Home", icon: House },
  { href: "/vendor/orders", label: "Orders", icon: ClipboardList },
  { href: "/vendor/inventory", label: "Inventory", icon: Boxes },
  { href: "/vendor/product-requests", label: "Requests", icon: Lightbulb },
  { href: "/vendor/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/vendor/earnings", label: "Earnings", icon: Wallet },
  { href: "/vendor/payouts", label: "Payouts", icon: Landmark },
  { href: "/vendor/notifications", label: "Notifications", icon: Bell },
  { href: "/vendor/profile", label: "Profile", icon: UserRound },
  { href: "/vendor/support", label: "Support", icon: LifeBuoy },
  { href: "/vendor/security", label: "Security", icon: ShieldCheck },
];

/** True when `current` is this nav item or a page inside it. "/vendor" only matches itself. */
export function isNavActive(href: string, current: string | null | undefined): boolean {
  if (!current) return false;
  if (href === "/vendor") return current === "/vendor" || current === "/vendor/home";
  return current === href || current.startsWith(`${href}/`);
}

const PRIMARY_HREFS = ["/vendor", "/vendor/orders", "/vendor/inventory", "/vendor/product-requests"];

function SideLink({ item, active }: { item: VendorNavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`vw-press flex min-h-[46px] items-center gap-3 rounded-full px-4 text-[15px] font-semibold ${
        active ? "bg-[#EAF2FF] text-[#0057FB] ring-1 ring-inset ring-[#0057FB]/20" : "text-[#3F4A63] hover:bg-[#F1F5FD] hover:text-[#0B1B3F]"
      }`}
    >
      <Icon aria-hidden="true" width={20} height={20} />
      <span>{item.label}</span>
    </Link>
  );
}

function BottomLink({ item, active }: { item: VendorNavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active ? "text-[#0057FB]" : "text-[#4F5B76]"}`}
    >
      <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors duration-300 ${active ? "bg-[#EAF2FF]" : ""}`}>
        <Icon aria-hidden="true" width={20} height={20} />
      </span>
      <span>{item.label}</span>
    </Link>
  );
}

/**
 * The signed-in frame for store pages: top bar (ring logo, store name, online state), side navigation on desktop, a
 * bottom bar with a "More" sheet on phones. Sends signed-out visitors to sign-in and unverified accounts to the email
 * check. Store-state routing is the page's job (see /vendor).
 */
export function VendorShell({ children, active }: { children: ReactNode; active?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useVendorSession();
  const [signingOut, setSigningOut] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Pages pass a short name ("orders"); the nav matches on the full path, so map it to "/vendor/<name>".
  const current = active ? `/vendor/${active}` : pathname;
  const storeName = session.me?.application?.storeName || "Your store";
  const online = session.me?.isOnline === true;

  useEffect(() => {
    if (session.authPhase === "signed-out") router.replace(VENDOR_HOME_ROUTES.signIn);
    else if (session.account && !session.account.emailVerified) router.replace(VENDOR_HOME_ROUTES.verifyEmail);
  }, [session.authPhase, session.account, router]);

  // The sheet closes on navigation, and on Escape (focus returns to the More button).
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const blocked = session.authPhase !== "signed-in" || (session.account !== null && !session.account.emailVerified);

  async function signOut() {
    if (signingOut) return;
    setConfirmingSignOut(false);
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOutVendor();
      router.replace(VENDOR_HOME_ROUTES.signIn);
    } catch (err) {
      setSignOutError(messageForError(err));
      setSigningOut(false);
    }
  }

  const primary = VENDOR_NAV_ITEMS.filter((i) => PRIMARY_HREFS.includes(i.href));
  const overflow = VENDOR_NAV_ITEMS.filter((i) => !PRIMARY_HREFS.includes(i.href));
  const moreActive = overflow.some((i) => isNavActive(i.href, current));

  return (
    <div className="min-h-screen text-[#0B1B3F]">
      <header className="sticky top-0 z-30 border-b border-[#0B1B3F]/[0.08] bg-white/90 shadow-[0_8px_24px_-20px_rgba(20,71,230,0.5)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-3 px-4 lg:px-8">
          <Link href="/vendor" className="flex min-h-[48px] min-w-0 flex-col justify-center sm:flex-row sm:items-center sm:gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/glowvai-wordmark.png" alt="GlowVai" width={132} height={35} className="block h-6 w-auto shrink-0" />
            <span className="mt-0.5 block min-w-0 truncate text-[14px] font-semibold leading-tight text-[#3F4A63] sm:mt-0 sm:border-l sm:border-[#0B1B3F]/15 sm:pl-4">{storeName}</span>
          </Link>
          {session.authPhase === "signed-in" ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {session.me ? <StatusChip tone={online ? "ok" : "neutral"}>{online ? "Online" : "Offline"}</StatusChip> : null}
              <button
                type="button"
                onClick={() => setConfirmingSignOut(true)}
                aria-haspopup="dialog"
                disabled={signingOut}
                className="min-h-[48px] rounded-full px-3 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF] disabled:opacity-60"
              >
                {signingOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          ) : null}
        </div>
        {confirmingSignOut ? (
          <div className="mx-auto max-w-[1280px] px-4 pb-3">
            <div role="alertdialog" aria-labelledby="signout-title" className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#BFD4FF] bg-[#EAF2FF] p-4">
              <p id="signout-title" className="text-[15px] font-semibold text-[#0B1B3F]">Sign out of your store?</p>
              <div className="flex gap-2">
                <button type="button" autoFocus onClick={() => setConfirmingSignOut(false)} aria-label="Stay signed in" className="min-h-[48px] rounded-full border border-[#0057FB]/30 bg-white px-5 text-[14px] font-semibold text-[#0057FB]">
                  Stay signed in
                </button>
                <button type="button" onClick={signOut} aria-label="Confirm sign out" className="min-h-[48px] rounded-full bg-[#0057FB] px-5 text-[14px] font-semibold text-white">
                  Sign out
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {signOutError ? (
          <div className="mx-auto max-w-[1280px] px-4 pb-3">
            <Notice>{signOutError}</Notice>
          </div>
        ) : null}
      </header>

      <div className="mx-auto flex max-w-[1280px] gap-6 px-4 pb-32 pt-5 md:pb-12 md:pt-8 lg:gap-10 lg:px-8">
        <nav aria-label="Store" className="hidden w-56 shrink-0 md:block lg:w-64">
          <div className="vw-card sticky top-24 flex flex-col gap-1 rounded-[28px] border border-[#0B1B3F]/[0.09] bg-white p-3">
            <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8A94AB]">Your store</p>
            {VENDOR_NAV_ITEMS.map((item) => (
              <SideLink key={item.href} item={item} active={isNavActive(item.href, current)} />
            ))}
          </div>
        </nav>
        <main id="main" className="vw-fade-in min-w-0 flex-1">
          {blocked ? <Skeleton lines={4} /> : children}
        </main>
      </div>

      <nav aria-label="Store (phone)" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#0B1B3F]/[0.08] bg-white/95 backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-lg px-2 pb-[env(safe-area-inset-bottom)]">
          {primary.map((item) => (
            <BottomLink key={item.href} item={item} active={isNavActive(item.href, current)} />
          ))}
          <button
            ref={moreButtonRef}
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${moreActive ? "text-[#0057FB]" : "text-[#4F5B76]"}`}
          >
            <span className={`grid h-8 w-14 place-items-center rounded-full ${moreActive ? "bg-[#EAF2FF]" : ""}`}>
              <Ellipsis aria-hidden="true" width={20} height={20} />
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" tabIndex={-1} aria-label="Close menu" onClick={() => setMoreOpen(false)} className="vw-backdrop absolute inset-0 bg-[#0B1B3F]/40" />
          <div role="dialog" aria-modal="true" aria-label="More pages" className="vw-sheet absolute inset-x-0 bottom-0 rounded-t-[28px] bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 shadow-[0_-24px_60px_-20px_rgba(11,27,63,0.5)]">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[17px] font-semibold">More</p>
              <button
                ref={closeRef}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  moreButtonRef.current?.focus();
                }}
                className="min-h-[48px] rounded-full px-4 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF]"
              >
                Close
              </button>
            </div>
            <ul className="grid grid-cols-2 gap-2">
              {overflow.map((item) => {
                const Icon = item.icon;
                const on = isNavActive(item.href, current);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={on ? "page" : undefined}
                      className={`flex min-h-[56px] items-center gap-3 rounded-[18px] border px-4 text-[15px] font-semibold ${on ? "border-[#0057FB]/30 bg-[#EAF2FF] text-[#0057FB]" : "border-[#0B1B3F]/[0.09] text-[#0B1B3F]"}`}
                    >
                      <Icon aria-hidden="true" width={20} height={20} />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const SELLING_POINTS: readonly { title: string; body: string }[] = [
  { title: "Orders from your area", body: "New orders arrive at your store from customers nearby." },
  { title: "Simple stock and price control", body: "Update what you have and what it costs in a few taps." },
  { title: "Clear earnings", body: "See what each order earns you and when payouts are made." },
];

function BrandRings() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <span className="vw-ring-a absolute -right-24 -top-28 h-[340px] w-[340px] rounded-full border border-white/20 lg:-right-40 lg:-top-24 lg:h-[620px] lg:w-[620px]" />
      <span className="vw-ring-b absolute -right-10 -top-16 h-[220px] w-[220px] rounded-full border border-white/25 lg:-right-16 lg:top-4 lg:h-[420px] lg:w-[420px]" />
      <span className="absolute right-3 top-[58px] h-[110px] w-[110px] rounded-full border-2 border-white/30 lg:right-20 lg:top-32 lg:h-[220px] lg:w-[220px]" />
      <span className="absolute -bottom-32 -left-24 hidden h-[420px] w-[420px] rounded-full border border-white/15 lg:block" />
    </div>
  );
}

/**
 * Sign-in, create-account, reset and email-check screens (no store navigation). Phone: a ring and wordmark header over
 * a lifted white sheet. Desktop: a brand panel on the left and the form card on the right.
 */
export function VendorAuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen text-[#0B1B3F] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="vw-brand relative overflow-hidden px-6 pb-16 pt-9 text-white lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-14 lg:py-14">
        <BrandRings />
        <div className="relative mx-auto flex max-w-md items-center justify-between gap-3 lg:mx-0 lg:block lg:max-w-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/glowvai-wordmark-white.png" alt="GlowVai" width={132} height={35} className="h-8 w-auto lg:h-10" />
          <span className="rounded-full bg-white/15 px-3 py-1 text-[12px] font-semibold uppercase tracking-[0.14em] ring-1 ring-inset ring-white/25 lg:mt-6 lg:inline-block">Store partner</span>
        </div>
        <div className="relative hidden lg:block lg:max-w-lg">
          <p className="text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] xl:text-[46px]">Your store, on the GlowVai platform.</p>
          <ul className="mt-9 space-y-5">
            {SELLING_POINTS.map((p) => (
              <li key={p.title} className="flex items-start gap-4">
                <span aria-hidden="true" className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/15 ring-1 ring-inset ring-white/30">
                  <span className="h-2.5 w-2.5 rounded-full bg-white" />
                </span>
                <span>
                  <span className="block text-[17px] font-semibold">{p.title}</span>
                  <span className="mt-0.5 block text-[15px] leading-relaxed text-white/80">{p.body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative hidden text-[13px] text-white/70 lg:block">GlowVai. Skin-first cosmetics.</p>
        <p className="relative mx-auto mt-5 max-w-md text-[15px] text-white/85 lg:hidden">Orders, stock and earnings for your store.</p>
      </aside>

      <main id="main" className="relative -mt-9 px-4 pb-10 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:px-10 lg:py-14">
        <div className="vw-sheet mx-auto w-full max-w-md rounded-[28px] border border-[#0B1B3F]/[0.07] bg-white p-6 shadow-[0_24px_60px_-28px_rgba(20,71,230,0.45)] sm:p-8 lg:max-w-[460px]">
          <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
          {subtitle ? <p className="mt-2 text-[15px] leading-relaxed text-[#4F5B76]">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

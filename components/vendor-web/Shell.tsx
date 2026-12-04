"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Bell, Boxes, ClipboardList, House, LogOut, UserRound, Wallet, type LucideProps } from "lucide-react";
import { signOutVendor, useVendorSession } from "@/lib/vendor-web/session";
import { VENDOR_HOME_ROUTES } from "@/lib/vendor-web/routing";
import { messageForError } from "@/lib/vendor-web/errors";
import { Notice } from "./ui/Notice";
import { Skeleton } from "./ui/Skeleton";
import { ToastHost } from "./ui/Toast";
import { vendorTitle } from "@/lib/vendor-web/titles";
import { useDocumentTitle } from "@/lib/vendor-web/useDocumentTitle";
import { CONNECTION_TEXT, useConnection } from "@/lib/vendor-web/connection";

/** Small connection chip for the top bar: nothing when all is well. Never a full-width banner. */
function ConnectionChip() {
  const state = useConnection();
  if (state === "ok") return null;
  return (
    <span role="status" aria-live="polite" className="mb-2 inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 text-[12px] font-semibold text-[#334155]">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 animate-pulse motion-reduce:animate-none rounded-full bg-[#64748B]" />
      <span>{CONNECTION_TEXT[state]}</span>
    </span>
  );
}

export interface VendorNavItem {
  href: string;
  label: string;
  icon: ComponentType<LucideProps>;
  /** Pages reached from this tab, so the tab stays highlighted inside them (same grouping as the vendor app). */
  also?: readonly string[];
}

/** The vendor app's five tabs, in the app's order. Every other page is reached from one of these. */
export const VENDOR_NAV_ITEMS: readonly VendorNavItem[] = [
  { href: "/vendor", label: "Home", icon: House, also: ["/vendor/home", "/vendor/notifications"] },
  { href: "/vendor/orders", label: "Orders", icon: ClipboardList },
  { href: "/vendor/inventory", label: "Inventory", icon: Boxes, also: ["/vendor/product-requests"] },
  { href: "/vendor/earnings", label: "Earnings", icon: Wallet, also: ["/vendor/payouts", "/vendor/analytics"] },
  { href: "/vendor/profile", label: "Profile", icon: UserRound, also: ["/vendor/support", "/vendor/security", "/vendor/later", "/vendor/status"] },
];

/** The small line under the store name: live state for an approved store, the application state otherwise. */
export function storeLine(state: string | undefined, isOnline: boolean): { text: string; live: boolean } {
  switch (state) {
    case "APPROVED_ACTIVE":
      return isOnline ? { text: "Live", live: true } : { text: "Offline", live: false };
    case "APPROVED_PAUSED":
      return { text: "Paused", live: false };
    case "SUSPENDED":
      return { text: "Suspended", live: false };
    case "SUBMITTED":
    case "UNDER_REVIEW":
      return { text: "Under review", live: false };
    case "DOCUMENTS_REQUESTED":
      return { text: "Documents needed", live: false };
    case "REJECTED":
      return { text: "Not approved", live: false };
    case "NO_APPLICATION":
      return { text: "Setting up", live: false };
    default:
      return isOnline ? { text: "Live", live: true } : { text: "Offline", live: false };
  }
}

const underPath = (current: string, base: string) => current === base || current.startsWith(`${base}/`);

/** True when `current` is this tab or a page inside it. "/vendor" only matches itself (and the pages listed in `also`). */
export function isNavActive(href: string, current: string | null | undefined): boolean {
  if (!current) return false;
  const item = VENDOR_NAV_ITEMS.find((i) => i.href === href);
  if (href === "/vendor") return current === "/vendor" || (item?.also ?? []).some((a) => underPath(current, a));
  return underPath(current, href) || (item?.also ?? []).some((a) => underPath(current, a));
}

function SideLink({ item, active }: { item: VendorNavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`vw-press flex min-h-[44px] items-center gap-3 rounded-[10px] px-3.5 text-[14px] font-semibold ${
        active ? "bg-[#EEF3FF] text-[#0057FB]" : "text-[#5D6882] hover:bg-[#F6F8FC] hover:text-[#0F1A33]"
      }`}
    >
      <Icon aria-hidden="true" width={19} height={19} />
      <span>{item.label}</span>
    </Link>
  );
}

function BottomLink({ item, active }: { item: VendorNavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} aria-current={active ? "page" : undefined} className="gp-tab">
      <Icon aria-hidden="true" width={22} height={22} strokeWidth={active ? 2.4 : 2} />
      <span>{item.label}</span>
    </Link>
  );
}

/**
 * The signed-in frame for store pages: app bar (Glow Ring avatar, store name, live state, location), a left sidebar on
 * desktop (1024px and up), a bottom tab bar on phones. Sends signed-out visitors to sign-in and unverified accounts to
 * the email check. Store-state routing is the page's job (see /vendor).
 */
export function VendorShell({ children, active }: { children: ReactNode; active?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useVendorSession();
  const [signingOut, setSigningOut] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  // Pages pass a short name ("orders"); the nav matches on the full path, so map it to "/vendor/<name>".
  const current = active ? `/vendor/${active}` : pathname;
  const storeName = session.me?.application?.storeName || "Your store";
  const place = [session.me?.application?.city, session.me?.application?.pincode].filter(Boolean).join(" · ");
  const line = storeLine(session.me?.state, session.me?.isOnline === true);

  useDocumentTitle(vendorTitle(pathname));

  useEffect(() => {
    if (session.authPhase === "signed-out") router.replace(VENDOR_HOME_ROUTES.signIn);
    else if (session.account && !session.account.emailVerified) router.replace(VENDOR_HOME_ROUTES.verifyEmail);
  }, [session.authPhase, session.account, router]);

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

  return (
    <div className="min-h-screen text-[#0F1A33]">
      <header className="sticky top-0 z-30 border-b border-[#E4E9F2] bg-white">
        <div className="mx-auto flex h-[64px] max-w-[1120px] items-center gap-3 px-4 lg:px-6">
          <Link href="/vendor" className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3">
            <span aria-hidden="true" className="gp-ring h-10 w-10 text-[17px]">{storeName.trim().charAt(0).toUpperCase() || "G"}</span>
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-bold leading-tight tracking-[-0.01em]">{storeName}</span>
              <span className="flex items-center gap-1.5 text-[12px] leading-tight text-[#5D6882]">
                {session.me ? (
                  <>
                    <span aria-hidden="true" className={`gp-dot !h-[7px] !w-[7px] ${line.live ? "on" : ""}`} />
                    <span className={`font-semibold ${line.live ? "text-[#16794D]" : ""}`}>{line.text}</span>
                  </>
                ) : null}
                {place ? <span className="truncate">{session.me ? "· " : ""}{place}</span> : null}
              </span>
            </span>
          </Link>
          {session.authPhase === "signed-in" ? (
            <div className="flex shrink-0 items-center gap-1">
              <Link href="/vendor/notifications" aria-label="Notifications" className="grid h-11 w-11 place-items-center rounded-full text-[#25314D] hover:bg-[#F6F8FC]">
                <Bell aria-hidden="true" width={20} height={20} />
              </Link>
              <button
                type="button"
                onClick={() => setConfirmingSignOut(true)}
                aria-haspopup="dialog"
                aria-label="Sign out"
                disabled={signingOut}
                className="grid h-11 w-11 place-items-center rounded-full text-[#25314D] hover:bg-[#F6F8FC] disabled:opacity-60"
              >
                <LogOut aria-hidden="true" width={20} height={20} />
              </button>
            </div>
          ) : null}
        </div>
        {session.authPhase === "signed-in" ? (
          <div className="mx-auto max-w-[1120px] px-4 empty:hidden lg:px-6">
            <ConnectionChip />
          </div>
        ) : null}
        {confirmingSignOut ? (
          <div className="mx-auto max-w-[1120px] px-4 pb-3 lg:px-6">
            <div role="alertdialog" aria-labelledby="signout-title" className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#C7D8FF] bg-[#EEF3FF] p-3.5">
              <p id="signout-title" className="text-[15px] font-semibold text-[#0F1A33]">Sign out of your store?</p>
              <div className="flex gap-2">
                <button type="button" autoFocus onClick={() => setConfirmingSignOut(false)} aria-label="Stay signed in" className="min-h-[48px] rounded-[10px] border border-[#CBD5E1] bg-white px-5 text-[14px] font-semibold text-[#0F1A33]">
                  Stay signed in
                </button>
                <button type="button" onClick={signOut} aria-label="Confirm sign out" className="min-h-[48px] rounded-[10px] bg-[#0057FB] px-5 text-[14px] font-semibold text-white">
                  Sign out
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {signOutError ? (
          <div className="mx-auto max-w-[1120px] px-4 pb-3">
            <Notice>{signOutError}</Notice>
          </div>
        ) : null}
      </header>

      <div className="mx-auto flex max-w-[1120px] gap-6 px-4 pb-36 pt-4 lg:px-6 lg:pb-12 lg:pt-6">
        <nav aria-label="Store" className="hidden w-56 shrink-0 lg:block">
          <div className="gp-card sticky top-[88px] flex flex-col gap-0.5 p-2">
            <p className="gp-label px-3.5 pb-1 pt-2">Your store</p>
            {VENDOR_NAV_ITEMS.map((item) => (
              <SideLink key={item.href} item={item} active={isNavActive(item.href, current)} />
            ))}
          </div>
        </nav>
        <main id="main" className="vw-fade-in min-w-0 max-w-[820px] flex-1">
          {blocked ? <Skeleton lines={4} /> : children}
        </main>
      </div>

      <ToastHost />

      <nav aria-label="Store (phone)" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E4E9F2] bg-white lg:hidden">
        <div className="mx-auto flex max-w-lg px-1 pb-[env(safe-area-inset-bottom)]">
          {VENDOR_NAV_ITEMS.map((item) => (
            <BottomLink key={item.href} item={item} active={isNavActive(item.href, current)} />
          ))}
        </div>
      </nav>
    </div>
  );
}

const SELLING_POINTS: readonly { title: string; body: string }[] = [
  { title: "Nearby orders", body: "New orders ring on this page." },
  { title: "Stock and price", body: "Update counts and prices in a few taps." },
  { title: "Earnings", body: "Net per order, payouts and settlements." },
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
  const authPath = usePathname();
  useDocumentTitle(vendorTitle(authPath));
  return (
    <div className="min-h-screen text-[#0F172A] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="vw-brand relative overflow-hidden px-6 pb-16 pt-9 text-white lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-14 lg:py-14">
        <BrandRings />
        <div className="relative mx-auto flex max-w-md items-center justify-between gap-3 lg:mx-0 lg:block lg:max-w-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/glowvai-wordmark-white.png" alt="GlowVai" width={132} height={35} className="h-8 w-auto lg:h-10" />
          <span className="rounded-full bg-white/15 px-3 py-1 text-[12px] font-semibold uppercase tracking-[0.14em] ring-1 ring-inset ring-white/25 lg:mt-6 lg:inline-block">Store partner</span>
        </div>
        <div className="relative hidden lg:block lg:max-w-lg">
          <p className="text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] xl:text-[46px]">Run your store on GlowVai.</p>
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
        <p className="relative mx-auto mt-5 max-w-md text-[15px] text-white/85 lg:hidden">Orders, stock and earnings.</p>
      </aside>

      <main id="main" className="relative -mt-9 px-4 pb-10 lg:mt-0 lg:flex lg:items-center lg:justify-center lg:px-10 lg:py-14">
        <div className="vw-sheet mx-auto w-full max-w-md rounded-[28px] border border-[#E4E9F2] bg-white p-6 sm:p-8 lg:max-w-[460px]">
          <h1 className="text-[24px] font-bold leading-tight tracking-[-0.02em]">{title}</h1>
          {subtitle ? <p className="mt-1.5 text-[14px] leading-snug text-[#5D6882]">{subtitle}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

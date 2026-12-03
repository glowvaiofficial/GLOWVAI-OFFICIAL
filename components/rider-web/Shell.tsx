"use client";

// Frames for the rider account pages (sign-in, create account, verify email, onboarding, status). They reuse the vendor
// portal's look and UI kit (components/vendor-web/ui, vendor.css) so the two portals feel like one product.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { signOutRider, useRiderSession } from "@/lib/rider-web/session";
import { Notice } from "@/components/vendor-web/ui/Notice";
import { Skeleton } from "@/components/vendor-web/ui/Skeleton";

export const RIDER_ROUTES = {
  signIn: "/rider/sign-in",
  createAccount: "/rider/create-account",
  verifyEmail: "/rider/verify-email",
  onboarding: "/rider/onboarding",
  status: "/rider/status",
  home: "/rider",
} as const;

const POINTS: readonly { title: string; body: string }[] = [
  { title: "Deliveries near you", body: "New jobs reach you the moment they are assigned, with a sound." },
  { title: "Made for one hand", body: "Large buttons you can press on the move." },
  { title: "Your earnings, job by job", body: "Every delivery adds your rate, paid out weekly." },
];

/** Sign-in, create-account and email-check screens. Phone: ring header over a white sheet. Desktop: brand panel and form card. */
export function RiderAuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen text-[#0B1B3F] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="vw-brand relative overflow-hidden px-6 pb-16 pt-9 text-white lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:px-14 lg:py-14">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <span className="vw-ring-a absolute -right-24 -top-28 h-[340px] w-[340px] rounded-full border border-white/20 lg:-right-40 lg:-top-24 lg:h-[620px] lg:w-[620px]" />
          <span className="vw-ring-b absolute -right-10 -top-16 h-[220px] w-[220px] rounded-full border border-white/25 lg:-right-16 lg:top-4 lg:h-[420px] lg:w-[420px]" />
          <span className="absolute right-3 top-[58px] h-[110px] w-[110px] rounded-full border-2 border-white/30 lg:right-20 lg:top-32 lg:h-[220px] lg:w-[220px]" />
        </div>
        <div className="relative mx-auto flex max-w-md items-center justify-between gap-3 lg:mx-0 lg:block lg:max-w-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/glowvai-wordmark-white.png" alt="GlowVai" width={132} height={35} className="h-8 w-auto lg:h-10" />
          <span className="rounded-full bg-white/15 px-3 py-1 text-[12px] font-semibold uppercase tracking-[0.14em] ring-1 ring-inset ring-white/25 lg:mt-6 lg:inline-block">Delivery partner</span>
        </div>
        <div className="relative hidden lg:block lg:max-w-lg">
          <p className="text-[40px] font-semibold leading-[1.08] tracking-[-0.02em] xl:text-[46px]">Deliver for GlowVai, on your own schedule.</p>
          <ul className="mt-9 space-y-5">
            {POINTS.map((p) => (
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
        <p className="relative mx-auto mt-5 max-w-md text-[15px] text-white/85 lg:hidden">Join the GlowVai delivery team.</p>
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

/** The signed-in frame for onboarding and status: a top bar with the rider's email and sign out. Signed-out visitors go to sign-in, unverified accounts to the email check. */
export function RiderShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const s = useRiderSession();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (s.phase === "signed-out") router.replace(RIDER_ROUTES.signIn);
    else if (s.account && !s.account.emailVerified) router.replace(RIDER_ROUTES.verifyEmail);
  }, [s.phase, s.account, router]);
  const blocked = s.phase !== "signed-in" || (s.account !== null && !s.account.emailVerified);
  async function out() {
    if (busy) return;
    setBusy(true);
    await signOutRider().catch(() => undefined);
    router.replace(RIDER_ROUTES.signIn);
  }
  return (
    <div className="min-h-screen text-[#0B1B3F]">
      <header className="sticky top-0 z-30 border-b border-[#0B1B3F]/[0.08] bg-white/90 shadow-[0_8px_24px_-20px_rgba(20,71,230,0.5)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[860px] items-center justify-between gap-3 px-4">
          <Link href={RIDER_ROUTES.status} className="flex min-h-[48px] min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/glowvai-wordmark.png" alt="GlowVai" width={132} height={35} className="block h-6 w-auto shrink-0" />
            <span className="hidden min-w-0 truncate border-l border-[#0B1B3F]/15 pl-3 text-[14px] font-semibold text-[#3F4A63] sm:block">Delivery partner</span>
          </Link>
          {s.phase === "signed-in" ? (
            <button type="button" onClick={out} disabled={busy} className="min-h-[48px] rounded-full px-3 text-[14px] font-semibold text-[#0057FB] hover:bg-[#EAF2FF] disabled:opacity-60">
              {busy ? "Signing out..." : "Sign out"}
            </button>
          ) : null}
        </div>
      </header>
      <main id="main" className="vw-fade-in mx-auto max-w-[860px] px-4 pb-16 pt-6 md:pt-8">
        {s.error && !s.me ? (
          <Notice title="We could not load your account" onRetry={() => void s.refresh()} retrying={s.loading}>
            {s.error}
          </Notice>
        ) : blocked || !s.me ? (
          <Skeleton lines={4} />
        ) : (
          children
        )}
      </main>
    </div>
  );
}

import React from "react";
import type { Metadata } from "next";
import "@/app/pages-kit.css";
import Link from "next/link";
import { Play } from "lucide-react";
import { AffiliateClickCapture } from "@/components/affiliate/AffiliateClickCapture";
import { PhoneDemo } from "@/components/home/PhoneDemo";
import { Section, focusRing, pillCta } from "@/components/home/shared";
import { APP_PUBLIC, PLAY_LISTING_URL } from "@/config/app";
import { SITE_URL } from "@/lib/site-url";
import { InviteCode } from "./InviteCode";

const DESCRIPTION = "Shop skincare, track your order and scan your skin in the GlowVai app for Android.";

export const metadata: Metadata = {
  title: "Get the app",
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/get-app` },
  openGraph: {
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "GLOW VAI skincare" }],
    title: "Get the GlowVai app",
    description: DESCRIPTION,
    url: `${SITE_URL}/get-app`,
  },
};

export default function GetAppPage() {
  return (
    <Section labelledBy="get-app-title" pad="md" className="gv-pg-halo">
      <AffiliateClickCapture />
      <div className="grid grid-cols-1 items-center gap-x-12 gap-y-12 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <h1 id="get-app-title" className="max-w-[14ch] font-display text-[clamp(2.375rem,1.5rem+4vw,4.5rem)] font-bold leading-[1.02] tracking-[-0.035em] text-ink">
            Shop in the GlowVai app.
          </h1>
          <p className="mt-5 max-w-[44ch] text-[clamp(1.0625rem,1rem+0.4vw,1.25rem)] leading-[1.55] text-ink-muted">
            Products, orders, delivery tracking and the free skin scan are all in the app.
          </p>
          <InviteCode />
          <a
            href={PLAY_LISTING_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-track="play_store_click"
            data-track-location="get_app"
            className={`${pillCta} mt-8 w-full sm:w-auto`}
          >
            <Play className="h-5 w-5 fill-current" aria-hidden="true" />
            Open in Play Store
          </a>
          {!APP_PUBLIC && (
            <p className="mt-4 max-w-[46ch] text-[15px] leading-snug text-ink-muted">
              The app is in testing, so for now Google Play opens it only for invited testers. If you see &ldquo;not found&rdquo;, it is not open to you yet.
            </p>
          )}
          <p className="mt-4 text-[15px] text-ink-muted">
            For Android phones. Already ordered and need help?{" "}
            <Link href="/help" className={`gv-link-inline rounded font-medium text-ink underline underline-offset-[3px] ${focusRing}`}>
              Open help
            </Link>
          </p>
        </div>
        <div className="flex justify-center lg:col-span-6">
          <PhoneDemo />
        </div>
      </div>
    </Section>
  );
}

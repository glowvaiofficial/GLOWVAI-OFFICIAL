import React from "react";
import Link from "next/link";
import "@/app/pages-kit.css";
import { AffiliateClickCapture } from "@/components/affiliate/AffiliateClickCapture";
import { MainCta, PageTop } from "@/components/art/art";
import { APP_PUBLIC, PLAY_LISTING_URL } from "@/config/app";
import { pageMeta } from "@/lib/seo/page-meta";
import { InviteCode } from "./InviteCode";

export const metadata = pageMeta("/get-app", "Get the app", "Scan your skin, shop and follow your order in the Glowvai app for Android.");

export default function GetAppPage() {
  return (
    <PageTop id="get-app-title" title="The app is where it happens" lead="The scan, your report, the products and your orders are all in the Glowvai app for Android." art="scan">
      <AffiliateClickCapture />
      <InviteCode />
      <div className="a-actions">
        {!APP_PUBLIC && <MainCta from="get_app" />}
        <a href={PLAY_LISTING_URL} target="_blank" rel="noopener noreferrer" data-track="play_store_click" data-track-location="get_app" className={APP_PUBLIC ? "a-btn" : "a-link"}>Open in Google Play</a>
      </div>
      {!APP_PUBLIC && <p className="mt-6 max-w-[36em]">The app is still being tested, so Google Play opens it only for people we have invited. If you see &ldquo;not found&rdquo;, message us first.</p>}
      <p className="mt-4">Already ordered? <Link href="/help" className="a-link">Get help</Link></p>
    </PageTop>
  );
}

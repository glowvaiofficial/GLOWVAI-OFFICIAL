import React from "react";
import type { Metadata } from "next";
import { siteConfig, BRAND_NAME } from "@/config/site";
import { DataRequestForm } from "@/components/privacy/DataRequestForm";
import { DocPage, DocSection, DocList } from "@/components/pages/DocPage";
import { focusRing } from "@/components/home/shared";
import { MobileContents } from "../help/_ui/MobileContents";
import { SITE_URL } from "@/lib/site-url";
import { emailFor } from "@/config/emails";

export const metadata: Metadata = {
  title: "Delete your account",
  description: "How to delete your GLOW VAI account and data, what is removed and what we must keep.",
  alternates: { canonical: `${SITE_URL}/delete-account` },
};

const sections = [
  { id: "in-app", title: "1. Delete in the app" },
  { id: "without-app", title: "2. Delete without the app" },
  { id: "what", title: "3. What is deleted and what is kept" },
];

const link = `gv-link-inline text-ink underline underline-offset-4 decoration-ink/30 hover:decoration-ink rounded ${focusRing}`;

export default function DeleteAccountPage() {
  const mail = emailFor("privacy");
  return (
    <DocPage
      id="delete-title"
      eyebrow="Your data"
      title="Delete your account."
      updated="14 December 2026"
      draft={!siteConfig.LEGAL_APPROVED}
      sections={sections}
    >
      <MobileContents sections={sections} />

      <DocSection id="in-app" title={sections[0].title}>
        <p>Open the {BRAND_NAME} app, then go to Account, Settings and security, Privacy centre, and tap &ldquo;Request account deletion&rdquo;. Our team removes your account within 7 business days. You can cancel the request until we start.</p>
      </DocSection>

      <DocSection id="without-app" title={sections[1].title}>
        <p>If you no longer have the app, send the request here or email <a href={`mailto:${mail}`} className={link}>{mail}</a> from your registered email address, with the mobile number of your account so we can find it. We will confirm by SMS or email and delete the account within 7 business days.</p>
        <DataRequestForm />
      </DocSection>

      <DocSection id="what" title={sections[2].title}>
        <DocList
          items={[
            <><strong className="font-semibold text-ink">Deleted:</strong> your profile, saved addresses, skin scan results and any scan photos you uploaded, saved items, wishlist, coins, devices and notification tokens, and your consent choices.</>,
            <><strong className="font-semibold text-ink">Kept, because the law requires it:</strong> order, payment, refund and invoice records, and security logs, for at least one year and as long as tax and consumer laws require. They are kept separate from your profile and erased when the period ends.</>,
            <><strong className="font-semibold text-ink">Not recoverable:</strong> unused coins and gift card balance are lost when the account is deleted. Open orders must be delivered or cancelled first.</>,
          ]}
        />
        <p>Questions? Read the <a href="/privacy" className={link}>privacy policy</a>.</p>
      </DocSection>
    </DocPage>
  );
}

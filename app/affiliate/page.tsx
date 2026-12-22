import type { Metadata } from "next";
import Link from "next/link";
import { Section, SectionTitle, focusRing } from "@/components/home/shared";
import { PageHero, Panel, StepCard, pillCta, pillGhost } from "@/components/pages/kit";
import { COMMISSION_LINE } from "@/lib/shop/affiliate/projection";
import { AFFILIATE_CONFIG } from "@/lib/shop/affiliate/config";
import { SITE_URL } from "@/lib/site-url";

export const metadata: Metadata = {
  title: "GlowVai Affiliate programme",
  description: "Share GlowVai with your audience. Get your own link, see your clicks and attributed orders, and track your status.",
  alternates: { canonical: `${SITE_URL}/affiliate` },
};

const steps = [
  { title: "Apply", body: "Tell us your display name, where you share, your audience size range and the categories you cover. Accept the affiliate rules." },
  { title: "Get your link", body: "Once approved, you get one link to share. It opens the GlowVai shop with your code." },
  { title: "Track it", body: "Your dashboard shows clicks, the orders placed through your link, and your status." },
];

export default function AffiliatePage() {
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="affiliate-title"
        eyebrow="GlowVai Affiliate"
        title="Share GlowVai with your audience"
        intro={
          <>
            <p>
              If you already share skincare, haircare, makeup, fragrance, bath and body or wellness with your followers, you can apply for an affiliate link.
              A customer who buys within {AFFILIATE_CONFIG.attributionWindowDays} days of clicking your link is attributed to you.
            </p>
            <p className="mt-3 text-[15px] text-ink-light">{COMMISSION_LINE}.</p>
          </>
        }
        actions={
          <>
            <Link href="/affiliate/apply" className={pillCta}>
              Apply to the programme
            </Link>
            <Link href="/affiliate/dashboard" className={`${pillGhost} min-h-[52px] px-6`}>
              Your dashboard
            </Link>
          </>
        }
      />

      <Section tone="deep" pad="tight" labelledBy="how-title">
        <SectionTitle id="how-title">How it works</SectionTitle>
        <ol className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          {steps.map((s, i) => (
            <StepCard key={s.title} n={String(i + 1).padStart(2, "0")} title={s.title}>
              {s.body}
            </StepCard>
          ))}
        </ol>
      </Section>

      <Section pad="tight" labelledBy="rules-title">
        <Panel className="gv-reveal max-w-[820px]">
          <SectionTitle id="rules-title" className="!text-[1.875rem]">Before you apply</SectionTitle>
          <ul className="mt-6 space-y-3 text-[16px] text-ink-light">
            {[
              `Use a verified email on your account, or an account that has existed for ${AFFILIATE_CONFIG.minAccountAgeDays} days.`,
              "One open application at a time. Channel links must be full https:// addresses; short links are not accepted.",
              "Disclose that you are a GlowVai affiliate, and make no medical claims or promises of results.",
            ].map((t) => (
              <li key={t} className="relative pl-5 before:absolute before:left-0 before:top-[0.72em] before:h-1.5 before:w-1.5 before:rounded-full before:bg-brand/60 before:content-['']">
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-6 text-[15px]">
            Read the full <Link href="/affiliate/terms" className={`gv-link-inline rounded underline decoration-ink/30 underline-offset-4 hover:decoration-brand ${focusRing}`}>affiliate terms</Link>.
          </p>
        </Panel>
      </Section>
    </div>
  );
}

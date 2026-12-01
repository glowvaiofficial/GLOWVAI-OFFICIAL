import type { Metadata } from "next";
import { Section } from "@/components/home/shared";
import { PageHero, Panel } from "@/components/pages/kit";
import { AffiliateApplyForm } from "@/components/affiliate/AffiliateApplyForm";

export const metadata: Metadata = {
  title: "Apply to the affiliate programme",
  description: "Apply to the GlowVai affiliate programme.",
  robots: { index: false, follow: false },
};

export default function AffiliateApplyPage() {
  return (
    <div className="bg-paper text-ink">
      <PageHero
        id="apply-title"
        size="sm"
        eyebrow="Affiliate application"
        title="Apply to the programme"
        intro="We review each application. You will see the status on your dashboard."
        crumbs={[{ label: "Home", href: "/" }, { label: "Affiliate", href: "/affiliate" }, { label: "Apply" }]}
      />
      <Section pad="tight">
        <Panel className="max-w-[680px]">
          <AffiliateApplyForm />
        </Panel>
      </Section>
    </div>
  );
}
